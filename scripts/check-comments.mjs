import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const lineBreak = /[\r\n\u2028\u2029]/;
const require = createRequire(import.meta.url);

function lineEnd(source, start) {
  let end = start;
  while (end < source.length && !lineBreak.test(source[end])) end++;
  return end;
}

function blockEnd(source, start, delimiter) {
  const end = source.indexOf(delimiter, start);
  if (end < 0) throw new Error('Missing ' + delimiter + ' at offset ' + start);
  return end + delimiter.length;
}

function quotedEnd(source, start) {
  for (let i = start + 1; i < source.length; i++) {
    if (source[i] === '\\') i++;
    else if (source[i] === source[start]) return i + 1;
  }
  throw new Error('Unterminated string at offset ' + start);
}

export function scanJsComments(source, jsx = false) {
  const ts = require('../node_modules/typescript');
  const file = jsx ? 'source.tsx' : 'source.ts';
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const options = { noLib: true, noResolve: true, types: [] };
  const host = ts.createCompilerHost(options);
  host.getSourceFile = name => name === file ? tree : undefined;
  const program = ts.createProgram([file], options, host);
  const [error] = program.getSyntacticDiagnostics(tree);
  if (error) throw Error('Invalid syntax at ' + error.start + ': ' + error.messageText);

  const comments = [];
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false);
  const kinds = new Set([ts.SyntaxKind.SingleLineCommentTrivia, ts.SyntaxKind.MultiLineCommentTrivia, ts.SyntaxKind.ShebangTrivia]);
  function visit(node) {
    if (ts.isJSDoc(node) || ts.isJsxText(node)) return;
    if (ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      scanEmbedded(ts, tree, node, comments);
    }
    if (!ts.isToken(node)) {
      node.getChildren(tree).forEach(visit);
      return;
    }
    const start = node.getStart(tree);
    if (start === node.pos) return;
    scanner.setText(source, node.pos, start - node.pos);
    for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
      if (kinds.has(kind)) comments.push({ start: scanner.getTokenPos(), end: scanner.getTextPos() });
    }
  }
  visit(tree);
  return comments.sort((a, b) => a.start - b.start);
}

function scanShellComments(source) {
  const comments = [];
  const heredocs = [];
  let arithmetic = 0;
  let quoted = false;
  const substitutions = [];
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const frame = substitutions.at(-1);
    if (ch === '\\') {
      i++;
    } else if (ch === '"') {
      quoted = !quoted;
    } else if (ch === '`') {
      const end = quotedEnd(source, i);
      const nested = scanShellComments(source.slice(i + 1, end - 1));
      for (const comment of nested) comments.push({ start: i + 1 + comment.start, end: i + 1 + comment.end });
      i = end - 1;
    } else if (source.startsWith('${', i)) {
      substitutions.push({ quoted, end: '}' });
      quoted = false;
      i++;
    } else if (source.startsWith('$(', i) && source[i + 2] !== '(') {
      substitutions.push({ quoted, end: ')', depth: 1 });
      quoted = false;
      i++;
    } else if (quoted) {
      continue;
    } else if (source.startsWith("$'", i)) {
      i = quotedEnd(source, i + 1) - 1;
    } else if (ch === "'") {
      i = blockEnd(source, i + 1, "'") - 1;
    } else if (frame?.end === '}') {
      if (ch === '}') quoted = substitutions.pop().quoted;
    } else if (ch === '\n' && heredocs.length) {
      for (const { delimiter, tabs } of heredocs) {
        for (;;) {
          const start = i + 1;
          if (start >= source.length) throw new Error('Unterminated heredoc ' + delimiter);
          i = lineEnd(source, start);
          const line = source.slice(start, i);
          if ((tabs ? line.replace(/^\t+/, '') : line) === delimiter) break;
        }
      }
      heredocs.length = 0;
    } else if (ch === '#' && (!i || /[\s;()|&<>]/.test(source[i - 1]))) {
      const end = lineEnd(source, i);
      comments.push({ start: i, end });
      i = end - 1;
    } else if (source.startsWith('((', i) && !arithmetic) {
      arithmetic = 2;
      i++;
    } else if (arithmetic) {
      if (ch === '(') arithmetic++;
      if (ch === ')') arithmetic--;
    } else if (frame && ch === '(') {
      frame.depth++;
    } else if (frame && ch === ')') {
      if (--frame.depth === 0) quoted = substitutions.pop().quoted;
    } else if (source.startsWith('<<<', i)) {
      i += 2;
    } else if (source.startsWith('<<', i)) {
      const match = /^<<(-?)[ \t]*(?:'([^'\n]+)'|"([^"\n]+)"|\\?([\w.-]+))/.exec(source.slice(i));
      if (!match) continue;
      const [, indent, single, double, bare] = match;
      if (/^\d+$/.test(bare) && /(?:^|\n)[ \t]*\d+[ \t]*$/.test(source.slice(0, i))) continue;
      heredocs.push({ delimiter: single ?? double ?? bare, tabs: indent === '-' });
      i += match[0].length - 1;
    }
  }
  if (quoted || substitutions.length) throw Error('Unterminated shell quote or command substitution');
  return comments;
}

function workflowComments(source, base, comments) {
  const offsets = [];
  const quote = source[0];
  let shell = '';
  for (let i = 1; i < source.length; i++) {
    if (quote === '"' && source[i] === '\\' && /[\r\n]/.test(source[i + 1] ?? '')) {
      i += source[i + 1] === '\r' && source[i + 2] === '\n' ? 2 : 1;
      while (/[ \t]/.test(source[i + 1] ?? '')) i++;
      continue;
    }
    offsets.push(base + i);
    if (quote === "'" && source.startsWith("''", i)) i++;
    else if (source[i] === quote) break;
    else if (source[i] === '\n' || source[i] === '\r') {
      if (source[i] === '\r' && source[i + 1] === '\n') i++;
      while (/[ \t]/.test(source[i + 1] ?? '')) i++;
      shell += ' ';
      continue;
    } else if (quote === '"' && source[i] === '\\') {
      const escape = source.slice(i).match(/^\\(?:x[\da-f]{2}|u[\da-f]{4}|U[\da-f]{8}|.)/i)?.[0];
      if (!escape) throw Error('Incomplete workflow escape');
      i += escape.length - 1;
      const value = escape.length > 2 ? String.fromCodePoint(parseInt(escape.slice(2), 16)) :
        ({ n: '\n', r: '\r', t: '\t' })[escape[1]] ?? escape[1];
      if (value.length === 2) offsets.push(offsets.at(-1));
      shell += value;
      continue;
    }
    shell += source[i];
  }
  for (const { start, end } of scanShellComments(shell)) comments.push({ start: offsets[start], end: offsets[end] });
}

function scanYamlComments(source, workflow) {
  const comments = [];
  let quote = '';
  let pendingRun = null;
  let block = null;
  let offset = 0;
  function finishBlock() {
    if (!block?.lines.length) return;
    const shell = block.lines.map(({ text }) => text).join('\n');
    for (const { start, end } of scanShellComments(shell)) {
      const row = shell.slice(0, start).split('\n').length - 1;
      const shift = block.lines[row].offset - shell.lastIndexOf('\n', start - 1) - 1;
      comments.push({ start: start + shift, end: end + shift });
    }
  }
  for (const line of source.split('\n')) {
    const base = offset;
    offset += line.length + 1;
    const indent = line.search(/\S/);
    if (block) {
      if (indent >= 0) block.contentIndent ??= indent;
      if (indent < 0 || (indent > block.parentIndent && indent >= block.contentIndent)) {
        const cut = Math.min(line.length, block.contentIndent ?? line.length);
        if (block.run) block.lines.push({ text: line.slice(cut), offset: base + cut });
        continue;
      }
      finishBlock();
      block = null;
    }
    if (indent < 0) continue;
    if (pendingRun !== null && indent <= pendingRun && line[indent] !== '#') pendingRun = null;
    let atStart = true;
    let parentIndent = indent;
    for (let i = indent; i < line.length; i++) {
      const ch = line[i];
      const key = workflow && !quote && atStart && /^(?:run|"run"|'run')\s*:/.exec(line.slice(i));
      if (key) {
        pendingRun = parentIndent;
        i += key[0].length - 1;
        continue;
      }
      const run = pendingRun !== null && !/\s|#/.test(ch);
      if (run) pendingRun = null;
      if (quote) {
        if (quote === '"' && ch === '\\') i++;
        else if (quote === "'" && line.startsWith("''", i)) i++;
        else if (ch === quote) {
          quote = '';
          atStart = false;
        }
      } else if (ch === '#' && (!i || /\s/.test(line[i - 1]))) {
        comments.push({ start: base + i, end: base + line.length });
        break;
      } else if (atStart && (ch === "'" || ch === '"')) {
        if (run) workflowComments(source.slice(base + i), base + i, comments);
        quote = ch;
      } else if (atStart && /^[|>](?:[+-]?[1-9]?|[1-9][+-])(?:\s+#.*|\s*)$/.test(line.slice(i))) {
        const width = line.slice(i).split(/\s/, 1)[0].match(/[1-9]/);
        block = {
          parentIndent: indent, contentIndent: width ? parentIndent + Number(width[0]) : null,
          run, lines: [],
        };
        atStart = false;
      } else if (!/\s/.test(ch)) {
        if (atStart && ch === '-' && /^-\s+[^|>\s]/.test(line.slice(i))) {
          parentIndent = i + 1 + line.slice(i + 1).search(/\S/);
        }
        atStart = '[{,'.includes(ch) || ((ch === ':' || (atStart && ch === '-')) && /\s/.test(line[i + 1] ?? ''));
      }
    }
  }
  finishBlock();
  if (quote) throw Error('Unterminated YAML string');
  return comments;
}

function skipCssTrivia(source, i, comments) {
  for (;;) {
    while (/\s/.test(source[i] ?? '')) i++;
    if (!source.startsWith('/*', i)) return i;
    const end = blockEnd(source, i + 2, '*/');
    comments.push({ start: i, end });
    i = end;
  }
}

function scanCssComments(source) {
  const comments = [];
  for (let i = 0; i < source.length; i++) {
    if (source.startsWith('/*', i)) {
      const end = blockEnd(source, i + 2, '*/');
      comments.push({ start: i, end });
      i = end - 1;
    } else if (source[i] === '\\') {
      i++;
    } else if (source[i] === '"' || source[i] === "'") {
      i = quotedEnd(source, i) - 1;
    } else if (source.slice(i, i + 4).toLowerCase() === 'url(' && !/[\w-]/.test(source[i - 1] ?? '')) {
      i = skipCssTrivia(source, i + 4, comments);
      if (source[i] === '"' || source[i] === "'") {
        i = quotedEnd(source, i);
      } else {
        while (i < source.length && !/[\s"'()]/.test(source[i])) i += source[i] === '\\' ? 2 : 1;
      }
      i = skipCssTrivia(source, i, comments);
      if (source[i] !== ')') throw Error('Unterminated CSS url at offset ' + i);
    }
  }
  return comments;
}

function readTag(source, start) {
  let i = start;
  let type;
  while (i < source.length) {
    if (source[i] === '>') return { end: i + 1, type, selfClosing: false };
    if (source.startsWith('/>', i)) return { end: i + 2, type, selfClosing: true };
    if (/[ \t\r\n\f/]/.test(source[i])) {
      i++;
      continue;
    }
    const name = i++;
    while (i < source.length && !/[ \t\r\n\f=/>]/.test(source[i])) i++;
    const attr = source.slice(name, i).toLowerCase();
    while (/[ \t\r\n\f]/.test(source[i] ?? '')) i++;
    let value = '';
    if (source[i] === '=') {
      i++;
      while (/[ \t\r\n\f]/.test(source[i] ?? '')) i++;
      const quote = source[i];
      if (quote === '"' || quote === "'") {
        const end = blockEnd(source, i + 1, quote);
        value = source.slice(i + 1, end - 1);
        i = end;
      } else {
        const begin = i;
        while (i < source.length && !/[ \t\r\n\f>]/.test(source[i])) i++;
        value = source.slice(begin, i);
      }
    }
    if (attr === 'type') type ??= value;
  }
  throw Error('Unterminated HTML tag at offset ' + start);
}

function isJavaScript(type = '') {
  const mime = type.replace(/&#(x[\da-f]+|\d+);?/gi, (_, n) =>
    String.fromCodePoint(/^x/i.test(n) ? parseInt(n.slice(1), 16) : Number(n)))
    .replaceAll('&sol;', '/').trim().split(';', 1)[0].trim();
  return !mime || /^(?:module|(?:text|application)\/(?:x-)?(?:java|ecma)script|text\/(?:javascript1\.[0-5]|jscript|livescript))$/i.test(mime);
}

function scanHtmlComments(source, xml = false) {
  const comments = [];
  let i = 0;
  let svgDepth = 0;
  while ((i = source.indexOf('<', i)) !== -1) {
    if (source.startsWith('<!--', i)) {
      const close = /--!?>/g;
      close.lastIndex = i + 4;
      if (!close.test(source)) throw Error('Unterminated HTML comment at offset ' + i);
      const end = close.lastIndex;
      comments.push({ start: i, end });
      i = end;
      continue;
    }
    const tag = /^<(\/?)([a-z][\w:-]*)\b/i.exec(source.slice(i));
    if (!tag) {
      i++;
      continue;
    }
    const attrs = readTag(source, i + tag[0].length);
    i = attrs.end;
    const name = tag[2].toLowerCase();
    if (name === 'svg' && !attrs.selfClosing) svgDepth = Math.max(0, svgDepth + (tag[1] ? -1 : 1));
    if ((xml || svgDepth) && attrs.selfClosing) continue;
    if (tag[1] || !['script', 'style', 'textarea', 'title'].includes(name)) continue;
    const close = new RegExp('</' + name + '\\s*>', 'ig');
    close.lastIndex = i;
    const end = close.exec(source)?.index ?? source.length;
    if (name === 'textarea' || name === 'title' || (name === 'script' && !isJavaScript(attrs.type))) {
      i = close.lastIndex || source.length;
      continue;
    }
    const scan = name === 'script' ? scanJsComments : scanCssComments;
    for (const comment of scan(source.slice(i, end))) {
      comments.push({ start: i + comment.start, end: i + comment.end });
    }
    i = close.lastIndex || source.length;
  }
  return comments;
}

export function scan(file, source) {
  const ext = path.extname(file).toLowerCase();
  if (/^\.[cm]?[jt]sx?$/.test(ext)) return scanJsComments(source, ext.endsWith('x'));
  if (ext === '.css' || file.toLowerCase().endsWith('.css.base')) return scanCssComments(source);
  if (['.html', '.htm', '.svg', '.xml'].includes(ext)) return scanHtmlComments(source, ext === '.svg' || ext === '.xml');
  if (['.sh', '.bash'].includes(ext)) return scanShellComments(source);
  if (['.yaml', '.yml'].includes(ext)) {
    const comments = scanYamlComments(source, file.startsWith('.github/workflows/'));
    return comments.sort((a, b) => a.start - b.start);
  }
  if (ext === '.toml') return scanTomlComments(source);
  if (ext === '.json') {
    JSON.parse(source);
    return [];
  }
  if (path.basename(file) === 'Dockerfile') return [...source.matchAll(/^[ \t]*(#.*)$/gm)].map(m => ({
    start: m.index + m[0].indexOf('#'), end: m.index + m[0].length
  }));
  throw Error('Unsupported file: ' + file);
}

export function* sources(root, dir = '') {
  for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const file = dir ? dir + '/' + entry.name : entry.name;
    if (['.git', 'node_modules', 'vendor', '.obsidian', '.idea', '.vscode', 'data.json'].includes(entry.name) ||
        ['main.js', 'scripts/preview-cards.html', 'scripts/preview-sidebar.html', 'src/templates/brand-fonts.ts'].includes(file)) continue;
    if (entry.isSymbolicLink()) throw Error('Linked input: ' + file);
    if (entry.isDirectory()) yield* sources(root, file);
    else if (/\.(?:[cm]?[jt]sx?|css(?:\.base)?|json|toml|html?|svg|xml|sh|bash|ya?ml)$/i.test(file) || entry.name === 'Dockerfile') yield file;
  }
}

function scanTomlComments(source) {
  const comments = [];
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '#') {
      const end = lineEnd(source, i);
      comments.push({ start: i, end });
      i = end - 1;
    } else if (c === '"' || c === "'") {
      const delim = source.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
      i += delim.length;
      while (i < source.length && !source.startsWith(delim, i)) {
        i += c === '"' && source[i] === '\\' ? 2 : 1;
      }
      if (i >= source.length) throw Error('Unterminated TOML string');
      i += delim.length - 1;
      if (delim.length === 3) {
        if (source[i + 1] === c) i++;
        if (source[i + 1] === c) i++;
      }
    }
  }
  return comments;
}

function scanEmbedded(ts, tree, node, comments) {
  const pieces = node.head ? [node.head, ...node.templateSpans.map(s => s.literal)] : [node];
  const text = pieces.map(piece => piece.text).join('x');
  const name = node.parent?.name?.getText(tree) ?? '';
  const tag = ts.isTaggedTemplateExpression(node.parent) ? node.parent.tag.getText(tree) : '';
  const html = tag === 'html' || /^(?:html|markup)$/i.test(name) ||
    /^\s*<(?:!doctype\b|!--|[a-z][\w:-]*(?:\s|\/?>))/i.test(text);
  const css = tag === 'css' || (/\/\*|\burl\(/i.test(text) && (
    /^\s*(?:[.:#@]?[\w-]+|\/\*|\*|\[)[^{}]*\{/.test(text) ||
    (/(?:css|styles|extras|vars)$/i.test(name) && /^\s*(?:\/\*|[\w-]+\s*:|@)/.test(text))
  ));
  const script = ts.isCallExpression(node.parent) && (node.parent.arguments[0]?.getText(tree) === 'entryPath' ||
    (node.parent.arguments[1] === node && /(?:^|\.)writeFileSync$/.test(node.parent.expression.getText(tree)) &&
      /^\s*(?:\/\/|\/\*)/.test(text)));
  if (!html && !css && !script) return;

  const offsets = [];
  const ends = [];
  for (const piece of pieces) {
    let pos = piece.getStart(tree) + 1;
    if (piece !== pieces[0]) {
      offsets.push(pos - 1);
      ends.push(pos);
    }
    const stop = piece.end - (piece === pieces.at(-1) ? 1 : 2);
    const before = offsets.length;
    while (pos < stop) {
      const start = pos;
      let units = 1;
      if (tree.text[pos] === '\\') {
        const escape = /^\\(?:\r\n|u\{[\da-fA-F]+\}|u[\da-fA-F]{4}|x[\da-fA-F]{2}|.)/s.exec(tree.text.slice(pos));
        if (!escape) throw Error('Incomplete embedded escape');
        pos += escape[0].length;
        if (lineBreak.test(escape[0][1])) continue;
        if (escape[0].startsWith('\\u{') && parseInt(escape[0].slice(3), 16) > 0xffff) units = 2;
      } else pos += tree.text.startsWith('\r\n', pos) ? 2 : 1;
      for (let n = 0; n < units; n++) {
        offsets.push(start);
        ends.push(pos);
      }
    }
    if (offsets.length - before !== piece.text.length) throw Error('Embedded template offset mismatch');
  }
  const scanInner = html ? scanHtmlComments : css ? scanCssComments : scanJsComments;
  for (const { start, end } of scanInner(text)) comments.push({ start: offsets[start], end: ends[end - 1] });
}

export const limits = { count: 21, lines: 21 };
const decisions = new Map(Object.entries({
  ".claude/skills/verify/verify-offline.ts": [
    "// Windows junctions must be unlinked without recursing into the shared dependency tree."
  ],
  "scripts/preview-sidebar.ts": [
    "/* Host button display rules can override [hidden] on thumbnails. */"
  ],
  "src/export-pipeline.ts": [
    "// Serializing custom properties slows Chrome rasterization on large cards."
  ],
  "src/markdown-parser.ts": [
    "// Leave no phantom spacer when dropping a whole-line embed."
  ],
  "src/pagination-engine.ts": [
    "// The coarse line cut can bisect a span before refinement even starts.",
    "// Mixed-width text can fit past the estimated cut. Refine against measured height."
  ],
  "src/palettes.ts": [
    "// Both rasterizers need concrete colors to match the Shadow DOM preview."
  ],
  "src/template-renderer.ts": [
    "// Pagination and CSS padding must reserve the same chrome height.",
    "// Rasterizers cannot reliably serialize shadow roots. Capture the light DOM card."
  ],
  "src/templates/blocks.ts": [
    "// Match an outer highlight before its URL so closing == stays outside href."
  ],
  "src/templates/cover-styles.ts": [
    "/* CARD_MODIFIER_STYLES */"
  ],
  "src/templates/cover.ts": [
    "// Detached cards have no geometry. Seed the first paint before shrink-only fitting."
  ],
  "src/templates/gallery.ts": [
    "// --- Brand-inspired templates (palettes/type from awesome-design-md) ---",
    "// Warm Sun adapts the warm theme from note-to-red."
  ],
  "src/templates/types.ts": [
    "// Reserve room for the platform overlay above the header."
  ],
  "src/view.ts": [
    "// Remove the cover H1 before measurement so pagination does not budget it twice.",
    "// Reapply note overrides from plugin settings to prevent bleed between notes.",
    "// Capture the card itself. Its offscreen parent has zero opacity."
  ],
  "styles.css": [
    "/* Bundled brand display fonts for offline rendering (SIL OFL licensed) */",
    "/* Auto-generated template styles — do not edit by hand */"
  ],
  "styles.css.base": [
    "/* Bundled brand display fonts for offline rendering (SIL OFL licensed) */"
  ]
}));

export function checkSource(file, source) {
  const allowed = new Set(decisions.get(file));
  const text = source.replaceAll('\r\n', '\n');
  let lines = 0;
  const comments = scan(file, text);
  for (const { start, end } of comments) {
    const raw = text.slice(start, end);
    if (!allowed.delete(raw)) throw Error('line ' + text.slice(0, start).split(lineBreak).length + ' unapproved comment');
    lines += raw.split(lineBreak).length;
  }
  return { count: comments.length, lines };
}

export function assertBudget({ count, lines, files }) {
  if (!files || count > limits.count || lines > limits.lines) throw Error('Comment budget exceeded or empty scope: ' + count + ' comments, ' + lines + ' lines');
}

export function check(root) {
  if (!existsSync(path.join(root, 'node_modules/typescript/lib/typescript.js'))) {
    throw Error('Missing local node_modules/typescript. Comment check requires the locked TypeScript compiler.');
  }
  let count = 0;
  let lines = 0;
  const paths = [];
  for (const file of sources(root)) {
    try {
      const result = checkSource(file, readFileSync(path.join(root, file), 'utf8'));
      count += result.count;
      lines += result.lines;
      paths.push(file);
    } catch (error) {
      throw Error(file + ': ' + error.message, { cause: error });
    }
  }
  const totals = { count, lines, files: paths.length };
  assertBudget(totals);
  return { ...totals, paths };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { count, lines, files, paths } = check(process.cwd());
  if (process.argv.includes('--files')) console.log(JSON.stringify(paths.sort()));
  console.log('SMART_RED_COMMENTS_PASS ' + count + '/' + limits.count + ' comments ' + lines + '/' + limits.lines + ' lines ' + files + ' files');
}
