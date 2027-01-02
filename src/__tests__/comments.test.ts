import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { verifyCommentProof } from '../../.claude/skills/verify/verify-offline';
import {
  assertBudget,
  check,
  checkSource,
  limits,
  scan,
} from '../../scripts/check-comments.mjs';

const probes: [string, string, string[]][] = [
  ['ts', 'const a = "/* string */ //"; // end', ['// end']],
  ['mjs', "const a = 'https://example.invalid/a';", []],
  ['js', 'const a = `// raw ${1 /* actual */}`;', ['/* actual */']],
  ['ts', 'const a = `${`/* raw */ ${1 // nested\n}`}`', ['// nested']],
  [
    'cjs',
    '#!/usr/bin/env node\n/** doc */ module.exports = 1;',
    ['#!/usr/bin/env node', '/** doc */'],
  ],
  ['ts', 'x /*a*/ / y //b', ['/*a*/', '//b']],
  ['ts', 'const n = x as Foo<T> / 2 /*cut*/', ['/*cut*/']],
  ['tsx', 'const f = <T extends {}>(x: T) => x; // ok', ['// ok']],
  ['tsx', 'const f = <T,>(x: T) => /[/*]/.test(x);', []],
  ['ts', 'interface X {} /[/*]/.test(x); // a', ['// a']],
  ['ts', 'enum X {} /[//]/.test(x); /* b */', ['/* b */']],
  ['ts', 'type X = {}\n/[/*]/.test(x); // c', ['// c']],
  ['ts', 'try {} catch {} /[/*]/.test(x); // d', ['// d']],
  ['js', 'if (x) /[//]/.test(y);', []],
  ['js', 'function f(){ return /https?:\\/\\//; } // end', ['// end']],
  [
    'ts',
    '/*first*/\n// second\u2028// third',
    ['/*first*/', '// second', '// third'],
  ],
  ['jsx', 'const a = <A /* inner */ x="/* text */" />', ['/* inner */']],
  ['tsx', 'const a = <A // props\n x={1} />', ['// props']],
  [
    'tsx',
    'const a = <><p>https://host /* text */</p>{/*child*/}</>',
    ['/*child*/'],
  ],
  ['tsx', 'const a = <A x={/*attr*/ /[/*]/} {...p} />', ['/*attr*/']],
  ['jsx', 'const a = <A> // raw\n /* visible */ </A>', []],
  ['tsx', 'const a = <A.B<C> /* generic */ />', ['/* generic */']],
  ['tsx', 'const a = <A></A> // trailing', ['// trailing']],
  [
    'ts',
    'const css = `.a { content:"/* text */" } /* embedded */`',
    ['/* embedded */'],
  ],
  ['ts', 'const vars = `--bg: ${color}; /* var */`', ['/* var */']],
  ['ts', 'const raw = css`/* tagged */`', ['/* tagged */']],
  ['ts', 'const raw = html`<div><!-- html --></div>`', ['<!-- html -->']],
  [
    'ts',
    'const html = `<style>.x{} /* s */</style><script>let n=1; // j\n</script>`',
    ['/* s */', '// j'],
  ],
  ['ts', 'const s = `literal // ignored /* untouched */`', []],
  ['css', 'a{content:"/* */";}/*css*/', ['/*css*/']],
  ['css.base', "a{content:'\\'/*text*/';} /* base */", ['/* base */']],
  [
    'css',
    'a{background:url( /* lead */ "a/*file*/" /* tail */ )}',
    ['/* lead */', '/* tail */'],
  ],
  ['css', "a{background:URL(/**/ /* next */ 'a//b')}", ['/**/', '/* next */']],
  ['css', 'a{src:url(https://example.invalid/a/*b*/c)}', []],
  ['css', 'a{src:url(data:image/png;base64,a//b)}/* next */', ['/* next */']],
  ['css', 'a{src:url(x\\)/*data*/)} /* end */', ['/* end */']],
  ['css', '/*one\n two*/.a{--x:1;/*var*/}', ['/*one\n two*/', '/*var*/']],
  [
    'html',
    '<p title="<!-- attr -->"> // text</p><!-- yes -->',
    ['<!-- yes -->'],
  ],
  ['html', '<STYLE media="a>b">b { content:"/*" }/*c*/</STYLE>', ['/*c*/']],
  [
    'htm',
    '<script type="module">const a=/[/*]/; // js\n</script><!-- tail -->',
    ['// js', '<!-- tail -->'],
  ],
  [
    'html',
    '<script>const raw="<!-- literal -->";</script><style>/* two */</style>',
    ['/* two */'],
  ],
  [
    'html',
    '<textarea><!-- shown --></textarea><title><!-- text --></title>',
    [],
  ],
  [
    'html',
    '<script type="application/json">{"x":"//"}</script><!-- end -->',
    ['<!-- end -->'],
  ],
  [
    'html',
    '<script data-type="application/json">/* js */</script>',
    ['/* js */'],
  ],
  [
    'svg',
    '<svg><!-- first --><style>/* second */</style></svg>',
    ['<!-- first -->', '/* second */'],
  ],
  ['sh', '#!/bin/sh\necho "$# # literal" # end', ['#!/bin/sh', '# end']],
  ['bash', 'echo ${var#x} foo#bar; echo $((16#ff)) # ok', ['# ok']],
  ['sh', "cat <<'EOF'\n# text\nEOF\n# real", ['# real']],
  ['sh', 'echo "$(echo a # nested\n)"', ['# nested']],
  ['yaml', 'color: "#fff" # comment\ntext: hi#there', ['# comment']],
  ['yml', 'body: |\n  # literal\n# real', ['# real']],
  ['yaml', "text: 'it''s # literal'\n# tail", ['# tail']],
  ['toml', 'key = """# multi\n # literal""" # end', ['# end']],
  ['json', '{"key":"// literal"}', []],
  ['ts', "export const envVars = `don't break me`;", []],
  ['ts', "const extraStyles = `user's theme`;", []],
  ['ts', "const extraStyles = `note: don't break {this}`;", []],
  [
    'ts',
    'const styles = `[data-x] { /* selected */ color:red; }`;',
    ['/* selected */'],
  ],
  ['ts', 'const css = `.a { content:"a\\\nb" } /* after */`', ['/* after */']],
  ['ts', 'const html = `<div>\\\r\n<!-- after --></div>`', ['<!-- after -->']],
  ['ts', 'const css = `.a{content:"\\u{1F600}"} /* after */`', ['/* after */']],
  [
    'ts',
    'const css = `.a{content:"${foo}\\u{1F600}"}\r\n/* after */`',
    ['/* after */'],
  ],
  ['ts', 'const tpl = `<div><!-- hidden --></div>`', ['<!-- hidden -->']],
  ['ts', 'const tpl = `body { /* hidden */ color:red; }`', ['/* hidden */']],
  ['ts', 'writeFileSync(otherPath, `// hidden`)', ['// hidden']],
  ['ts', 'const css = `.a {} /* after */\\\n`', ['/* after */']],
  [
    'html',
    '<script data-x=\' type="application/json"\'>// real\nlet a=1;</script>',
    ['// real'],
  ],
  [
    'ts',
    'const html = `<script data-x=\' type="application/json"\'>// real\n</script>`',
    ['// real'],
  ],
  [
    'html',
    '<script type="">/* empty */</script><script type="  ">// blank</script>',
    ['/* empty */', '// blank'],
  ],
  ['html', '<script type=TeXt/JavaScript defer>// js</script>', ['// js']],
  ['html', '<script type="text&#47;javascript">// real</script>', ['// real']],
  [
    'html',
    '<script data-x\u00a0type="application/json">// real</script>',
    ['// real'],
  ],
  [
    'html',
    '<script defer TYPE = " application/javascript ">// js</script>',
    ['// js'],
  ],
  [
    'html',
    '<script type="module" type="application/json">// module</script>',
    ['// module'],
  ],
  ['html', '<script type="application/ld+json">{"x": "// data"}</script>', []],
  ['html', '<script type=importmap>{"imports":{"a":"./a.js"}}</script>', []],
  [
    'html',
    '<script type="text/plain">it\'s // text</script><!-- real -->',
    ['<!-- real -->'],
  ],
  [
    'svg',
    '<svg><style/><!-- hidden svg comment --></svg>',
    ['<!-- hidden svg comment -->'],
  ],
  ['xml', '<doc><style/><!-- xml --></doc>', ['<!-- xml -->']],
  ['html', '<svg><script x=">" /><!-- real --></svg>', ['<!-- real -->']],
  ['html', '<script/>// still JS\n</script>', ['// still JS']],
  [
    'html',
    '<!-- a --!><script>// code\n</script><!-- b -->',
    ['<!-- a --!>', '// code', '<!-- b -->'],
  ],
  ['toml', 'a = """hello "world""""\n# hidden " here', ['# hidden " here']],
  ['toml', 'a = """hello ""world""""" # real', ['# real']],
  ['toml', "a = '''hello 'world''''\n# hidden ' here", ["# hidden ' here"]],
  ['toml', "a = '''hello ''world''''' # real", ['# real']],
  ['bash', "echo $'it\\'s # ok' # real", ['# real']],
  ['sh', 'echo "${x:-" # not a comment "}" # real', ['# real']],
  ['sh', 'echo ${x:-" # not a comment "} # real', ['# real']],
  ['sh', 'echo "`echo hi # hidden`" # outer', ['# hidden', '# outer']],
  ['sh', 'echo "`echo \\"# literal\\" # real\n`"', ['# real']],
  ['sh', 'echo "${x:-$(echo hi # nested\n)}" # outer', ['# nested', '# outer']],
];

for (const [index, [ext, code, expected]] of probes.entries()) {
  test('comment lexer ' + (index + 1) + ' .' + ext, () => {
    const file = 'sample.' + ext;
    expect(
      scan(file, code).map(({ start, end }) => code.slice(start, end)),
    ).toEqual(expected);
    if (expected.length)
      expect(() => checkSource(file, code)).toThrow('unapproved comment');
    else expect(checkSource(file, code).count).toBe(0);
  });
}

test('workflow run blocks and quoted commands expose shell comments', () => {
  const code = 'run: |\n  echo ok # shell\nrun: "echo hi # inline"\n';
  expect(
    scan('.github/workflows/example.yml', code).map(({ start, end }) =>
      code.slice(start, end),
    ),
  ).toEqual(['# shell', '# inline']);
});

for (const [index, [code, expected]] of (
  [
    ['run: "echo a\n      # hidden"', ['# hidden']],
    ['run:\n      "echo a # hidden"', ['# hidden']],
    ['- { run: "echo a # hidden" }', ['# hidden']],
    ['- { name: "run: # data", "run": "echo hi # real" }', ['# real']],
    ["- run: 'echo hi\n    # real' # outside", ['# real', '# outside']],
    ['run: "echo a\\n# hidden\\n echo b"', ['# hidden']],
    ['run: "echo a \\\n      # hidden"', ['# hidden']],
    ['- run:\n    # yaml\n    "echo ok # shell"', ['# yaml', '# shell']],
    ['run:\n  echo ok\nname: "echo ok # data"', []],
    [
      '- name: "run: echo # data"\n  run: "echo \\"# data\\" # real"',
      ['# real'],
    ],
  ] as [string, string[]][]
).entries()) {
  test('workflow scalar ' + (index + 1), () => {
    const file = '.github/workflows/example.yaml';
    expect(
      scan(file, code).map(({ start, end }) => code.slice(start, end)),
    ).toEqual(expected);
    if (expected.length)
      expect(() => checkSource(file, code)).toThrow('unapproved comment');
  });
}

test('approved text is bound to one path and occurrence', () => {
  const file = 'src/templates/cover-styles.ts';
  const marker = 'const styles = `/* CARD_MODIFIER_STYLES */`;';
  expect(checkSource(file, marker)).toEqual({ count: 1, lines: 1 });
  const escaped =
    'export const COVER_LAYOUT_STYLES = `\n.a{content:"\\u{1F600}"}\n/* CARD_MODIFIER_STYLES */\n`;';
  expect(checkSource(file, escaped)).toEqual({ count: 1, lines: 1 });
  expect(() => checkSource(file, marker + marker)).toThrow('unapproved');
  expect(() => checkSource(file, marker.replace('CARD', 'CARDS'))).toThrow(
    'unapproved',
  );
  expect(() => checkSource('fake.ts', marker)).toThrow('unapproved');
});

test('missing dependencies, malformed inputs and both budget overflows fail closed', () => {
  expect(() => check('absent-node-modules')).toThrow('node_modules/typescript');
  expect(() => scan('x.css', '/*')).toThrow();
  for (const value of [
    'url(foo; } /* hidden */',
    'url("abc" /* tail */',
    "url( /* lead */ 'abc'",
    'url(x\\)',
    'url(x; } /* hidden */ a{src:url(b)',
  ]) {
    expect(() => scan('x.css', 'a{background:' + value)).toThrow(
      'Unterminated CSS url',
    );
  }
  expect(() => scan('x.ts', 'const a = ')).toThrow();
  expect(() => scan('x.json', '{/*x*/}')).toThrow();
  expect(() => assertBudget({ ...limits, files: 0 })).toThrow();
  expect(() =>
    assertBudget({ ...limits, files: 1, count: limits.count + 1 }),
  ).toThrow();
  expect(() =>
    assertBudget({ ...limits, files: 1, lines: limits.lines + 1 }),
  ).toThrow();
});

function proofFor(paths: string[], marker: string) {
  return (
    marker +
    '\nSMART_RED_COMMENTS_SCOPE ' +
    createHash('sha256').update(JSON.stringify(paths.sort())).digest('hex')
  );
}

function requireScope(paths: string[]) {
  const actual = new Set(paths);
  const required = [
    'src/main.ts',
    'scripts/check-comments.mjs',
    'styles.css',
    'styles.css.base',
  ];
  for (const path of new Bun.Glob('{src,scripts}/**/*').scanSync({
    dot: true,
    onlyFiles: true,
  })) {
    const file = path.replaceAll('\\', '/');
    if (
      /(?:^|\/)(?:vendor|node_modules|\.git|\.obsidian|\.vscode|\.idea)\/|(?:^|\/)data\.json$/.test(
        file,
      )
    )
      continue;
    if (
      [
        'src/templates/brand-fonts.ts',
        'scripts/preview-cards.html',
        'scripts/preview-sidebar.html',
      ].includes(file)
    )
      continue;
    if (
      /\.(?:[cm]?[jt]sx?|css(?:\.base)?|json|toml|html?|svg|xml|sh|bash|ya?ml)$|\/Dockerfile$/i.test(
        file,
      )
    )
      required.push(file);
  }
  const missing = required.filter((file) => !actual.has(file));
  if (missing.length)
    throw Error('Missing comment inputs: ' + missing.join(', '));
}

test('repository comment ratchet passes under local Node', () => {
  const run = spawnSync('node', ['scripts/check-comments.mjs', '--files'], {
    encoding: 'utf8',
    timeout: 30000,
  });
  expect(run.status, run.stderr || run.error?.message).toBe(0);
  const [list, marker] = run.stdout.trim().split(/\r?\n/);
  const paths: string[] = JSON.parse(list);
  const proof = proofFor(paths, marker);
  console.log(proof);
  expect(limits.count).toBeLessThanOrEqual(21);
  expect(limits.lines).toBeLessThanOrEqual(21);
  const match = marker.match(
    /^SMART_RED_COMMENTS_PASS (\d+)\/(\d+) comments (\d+)\/(\d+) lines ([1-9]\d*) files$/,
  );
  expect(match).not.toBeNull();
  const [count, maxCount, lines, maxLines, files] = match!.slice(1).map(Number);
  expect([maxCount, maxLines]).toEqual([limits.count, limits.lines]);
  expect(count).toBeLessThanOrEqual(maxCount);
  expect(lines).toBeLessThanOrEqual(maxLines);
  expect(files).toBe(paths.length);
  expect(files).toBe(new Set(paths).size);
  requireScope(paths);
  expect(verifyCommentProof(proof).ok).toBe(true);
  const lower =
    'SMART_RED_COMMENTS_PASS 20/20 comments 20/20 lines ' + files + ' files';
  expect(verifyCommentProof(proofFor(paths, lower)).ok).toBe(true);
  for (const bad of [
    marker.replace(/\/\d+ comments/, '/99 comments'),
    marker.replace(/\/\d+ lines/, '/99 lines'),
  ]) {
    expect(verifyCommentProof(proofFor(paths, bad)).detail).toContain(
      'budget exceeds',
    );
  }
  for (const target of [
    'src/',
    'scripts/',
    'styles.css',
    'styles.css.base',
    'src/view.ts',
    'scripts/preview-tokens.ts',
  ]) {
    const missing = paths.filter((path) =>
      target.endsWith('/') ? !path.startsWith(target) : path !== target,
    );
    expect(() => requireScope(missing)).toThrow('Missing comment inputs');
    const reduced = marker.replace(/\d+ files$/, missing.length + ' files');
    expect(verifyCommentProof(proofFor(missing, reduced)).detail).toContain(
      'scope mismatch',
    );
  }
  expect(
    verifyCommentProof(proofFor([...paths.slice(1), 'fake.ts'], marker)).ok,
  ).toBe(false);
}, 35000);
