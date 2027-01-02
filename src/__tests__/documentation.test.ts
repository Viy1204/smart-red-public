import { expect, test } from 'bun:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { deepStrictEqual, ok } from 'node:assert';
import { templates, templateMap } from '../templates/gallery';
import { THEME_PRESETS } from '../palettes';
import * as palettes from '../palettes';
import * as exportPipeline from '../export-pipeline';
import { PaletteModal } from '../palette-modal';
import { TemplateModal } from '../template-modal';
import { WeChatInspectorModal } from '../wechat-inspector-modal';
import { READING_RHYTHMS } from '../typography';
import { DEFAULT_SETTINGS } from '../settings';
import {
  DEFAULT_EXPORT_CONFIG,
  coverFileName,
  pageFileName,
} from '../export-pipeline';
import { extractFrontmatterMeta } from '../markdown-parser';

const read = (file: string) =>
  readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const json = (file: string) => JSON.parse(read(file));
const pkg = json('package.json');
const manifest = json('manifest.json');
const runner = '.claude/skills/verify/verify-offline.ts';
const guide = '.claude/skills/verify/SKILL.md';
const verify = read(runner);
const stages = [
  ...verify.matchAll(
    /if \(opts.mode === '([\w-]+)' \|\| opts.mode === 'all'\)/g,
  ),
].map((m) => m[1]);
const entry = 'bun --no-env-file --no-install ' + runner;
const full = entry + ' all --evidence-dir <persistent-empty-dir>';
const tick = (s: string) => '`' + s + '`';

function* markdown(dir = ''): Generator<string> {
  for (const item of readdirSync(dir || '.', { withFileTypes: true })) {
    if (
      [
        '.git',
        'node_modules',
        'vendor',
        'dist',
        '.obsidian',
        '.idea',
        '.vscode',
      ].includes(item.name)
    )
      continue;
    const file = dir + item.name;
    if (item.isDirectory()) yield* markdown(file + '/');
    else if (item.isFile() && /\.md$/i.test(file) && file !== 'CHANGELOG.md')
      yield file;
  }
}

function checkExamples(file: string, text: string) {
  for (const [, command] of text.matchAll(
    /(?:^[ \t]*(?:[-*>$] )?|`)((?:bun|npm|node|npx)\s+[^`\r\n]+)/gm,
  )) {
    const cmd = command.trim();
    const script = /^npm (?:run )?([\w:-]+)$/.exec(cmd);
    if (script && (cmd.startsWith('npm run ') || cmd === 'npm test')) {
      ok(Object.hasOwn(pkg.scripts, script[1]), file + ': ' + cmd);
    } else {
      ok(
        [
          full,
          'bun install --frozen-lockfile',
          'npx skills add Viy1204/smart-red-public',
          ...stages.map((s) => entry + ' ' + s),
        ].includes(cmd),
        file + ': ' + cmd,
      );
    }
  }
  for (const [, link] of text
    .replace(/`[^`\n]+`/g, '')
    .matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
    if (!/^https?:\/\//.test(link))
      ok(existsSync(resolve(dirname(file), link)), file + ': ' + link);
  }
  for (const [, path] of text.matchAll(
    /(?:^[ \t]*|`)((?:src|scripts|\.claude|\.agents)\/[\w./-]+\.\w+)(?=`|\s|$)/gm,
  )) {
    ok(existsSync(path), file + ': ' + path);
  }
  const symbols: Record<string, unknown> = {
    ...palettes,
    ...exportPipeline,
    PaletteModal,
    TemplateModal,
    WeChatInspectorModal,
  };
  for (const [, name] of text.matchAll(
    /(?:^[ \t]*|`)([A-Za-z]\w*)(?:\(\)|(?<=Modal)(?=`|\s|$))/gm,
  )) {
    ok(typeof symbols[name] === 'function', file + ': ' + name);
  }
  for (const [, key, value] of text.matchAll(/`([a-zA-Z]\w*): ([^`\n]+)`/g)) {
    if (key === 'dividerMode')
      ok(["'ignore'", "'hairline'"].includes(value), value);
    else {
      const meta = extractFrontmatterMeta(
        '---\n' + key + ': ' + value + '\n---',
      );
      ok(Object.keys(meta).length === 1, file + ': ' + key);
      if (meta.preset)
        ok(
          DEFAULT_SETTINGS.brandPresets.some((p) => p.name === meta.preset),
          value,
        );
    }
  }
  for (const [, key] of text.matchAll(/(?:^[ \t]*|`)settings\.([\w.]+)/gm)) {
    let setting: any = DEFAULT_SETTINGS;
    for (const part of key.split('.')) {
      ok(Object.hasOwn(setting, part), key);
      setting = setting[part];
    }
  }
  ok(
    !/badge\/version-|Smart RED \d+\.\d+\.\d+|(?:src|scripts)\/[\w/.-]+\.(?:ts|mjs):\d+/.test(
      text,
    ),
    file,
  );
}

function checkReadme(text: string, zh: boolean) {
  const requireText = (s: string) => ok(text.includes(s), 'Missing: ' + s);
  requireText('Obsidian-%3E%3D' + manifest.minAppVersion + '-');
  requireText(
    manifest.name +
      (zh ? '：' : ': ') +
      read('src/main.ts').match(/addCommand\(\{[^}]*name: '([^']+)'/)![1],
  );
  requireText('.obsidian/plugins/' + manifest.id + '/');
  requireText('npm test\nnpm run build');
  requireText('2160 × 2880');
  requireText(zh ? tick('settings.cover.enabled') : tick('coverFileName()'));
  if (!zh) requireText(tick('pageFileName()'));
  for (const key of ['series', 'subtitle', 'cover', 'preset'])
    requireText('| ' + tick(key) + ' |');
  const rows = text.split('\n').filter((line) => line.startsWith('| '));
  const categories = [...new Set(templates.map((t) => t.category))];
  const start =
    rows.findIndex((line) =>
      line.startsWith(zh ? '| 分类 |' : '| Category |'),
    ) + 2;
  const catalog = [];
  for (const row of rows.slice(start)) {
    if (!/\| \d+ \| /.test(row)) break;
    catalog.push(row);
  }
  deepStrictEqual(catalog.length, categories.length);
  for (const [i, category] of categories.entries()) {
    const group = templates.filter((t) => t.category === category);
    const [, heading, count, entries] = catalog[i].split('|');
    if (!zh) ok(heading.includes(tick(category!)));
    deepStrictEqual(Number(count), group.length);
    const actual = [...entries.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    deepStrictEqual(actual.length, group.length * (zh ? 1 : 2));
    for (const t of group) {
      const id = tick(t.name);
      ok(
        entries.includes(
          zh
            ? category === 'brand'
              ? id
              : t.displayName + '（' + id
            : t.displayName +
                ' (' +
                id +
                ', ' +
                tick(t.defaultCoverLayout!) +
                ')',
        ),
        t.name,
      );
    }
  }
  requireText(
    templates.length +
      (zh ? ' 套内置模板' : ' across ' + categories.length + ' categories'),
  );
  const curated = THEME_PRESETS.filter((p) => p.group === 'curated');
  const classic = THEME_PRESETS.length - curated.length - 1;
  requireText(zh ? classic + ' 套经典配色' : classic + ' classic palettes');
  requireText(
    zh
      ? curated.length + ' 套 WCAG 校验语义配色'
      : curated.length + ' curated WCAG-verified semantic palettes',
  );
  for (const p of curated) {
    requireText(
      zh
        ? p.label + '（' + tick(p.id) + '）'
        : [
            p.tone === 'dark' ? 'Dark' : 'Light',
            p.label,
            tick(p.id),
            tick(p.theme.backgroundColor!),
            tick(p.theme.accentColor!),
          ].join(' | '),
    );
  }
  for (const p of READING_RHYTHMS) {
    const values = [
      p.fontSize + 'px',
      p.lineHeight,
      p.letterSpacing + 'em',
      p.paragraphGap + 'px',
      p.sidePadding + 'px',
    ];
    const row = rows.find((r) => r.startsWith('| ' + p.label + ' |'));
    deepStrictEqual(
      row
        ?.split('|')
        .slice(3, -1)
        .map((v) => v.replace(/[` ]/g, '')),
      values.map(String),
    );
  }
  for (const { name, id, snapshot: s } of DEFAULT_SETTINGS.brandPresets) {
    const palette = THEME_PRESETS.find((p) => p.id === s.paletteId)!;
    const layout = {
      auto: '自动',
      classic: '经典居中',
      poster: '满幅海报',
      split: '上下分割',
    }[s.coverLayout];
    requireText(
      zh
        ? [
            name,
            templateMap[s.template].displayName,
            palette.label,
            layout,
            [s.fontSize, s.chromeFontSize, s.sidePadding]
              .map((v) => tick(v + 'px'))
              .join(' / '),
          ].join(' | ')
        : [
            name,
            ...[id, s.template, s.paletteId, s.coverLayout].map(tick),
            s.fontSize + ' px',
            s.sidePadding + ' px',
          ].join(' | '),
    );
  }
}

function checkGuide(text: string) {
  ok(text.includes(full));
  deepStrictEqual(
    [...text.matchAll(/^\| `([\w-]+)` \|/gm)].map((m) => m[1]),
    stages,
  );
  deepStrictEqual(
    [
      ...verify.match(/const VALID_MODES = .*$/m)![0].matchAll(/'([\w-]+)'/g),
    ].map((m) => m[1]),
    [...stages, 'all'],
  );
}

test('published documentation matches the installed plugin and isolated runner', () => {
  deepStrictEqual(
    [
      manifest.version,
      manifest.isDesktopOnly,
      manifest.id,
      json('versions.json')[manifest.version],
    ],
    [pkg.version, true, pkg.name, manifest.minAppVersion],
  );
  deepStrictEqual(
    [
      DEFAULT_SETTINGS.exportPixelRatio,
      DEFAULT_EXPORT_CONFIG.pixelRatio,
      coverFileName('a'),
      pageFileName(0, 'a'),
    ],
    [2, 2, 'a-00.png', 'a-01.png'],
  );
  deepStrictEqual(pkg.scripts.test, 'bun --no-env-file --no-install test');
  deepStrictEqual(
    Object.keys(templateMap).sort(),
    templates.map((t) => t.name).sort(),
  );
  const docs = [...markdown()];
  ok(
    read('.agents/skills/verify/SKILL.md').includes(
      '](../../../' + guide + ')',
    ),
  );
  for (const file of docs) checkExamples(file, read(file));
  for (const file of [
    '.agents/skills/verify/SKILL.md',
    'skills/smart-red-typeset/SKILL.md',
    'skills/smart-red-typeset/references/example-article.md',
    'skills/smart-red-typeset/references/syntax-playbook.md',
  ])
    ok(docs.includes(file), file);
  checkReadme(read('README.md'), false);
  checkReadme(read('README.zh.md'), true);
  checkGuide(read(guide));
  console.log('SMART_RED_DOCS_PASS ' + docs.length + ' files');
});

for (const bad of [
  '`unknownExport()`',
  '  unknownExport()',
  '  scripts/missing.ts',
  '`settings.cover.typo`',
  '  settings.gone',
  '`dividerMode: bad`',
  '`preset: missing`',
  'npm run missing',
  '  bun test',
  '- `npm run deploy`',
  'See `node scripts/missing.js`',
  '`src/gone.ts`',
  '[guide](deleted.md)',
  '  ' + entry + ' publish',
  'Smart RED 9.9.9',
]) {
  test('reject documentation drift ' + bad, () =>
    expect(() => checkExamples('fixture.md', bad)).toThrow(),
  );
}

for (const key of [
  manifest.minAppVersion,
  '打开预览',
  'swiss-gallery',
  '#fafbfd',
  '`series`',
  '2160 × 2880',
  '35 px',
  'ai-deep-column',
]) {
  test('reject changed README contract ' + key, () => {
    expect(() =>
      checkReadme(read('README.md').replaceAll(key, 'wrong'), false),
    ).toThrow();
  });
}

test('detect missing verification stages and allow valid indented commands', () => {
  checkExamples(
    'fixture.md',
    '`settings.cover.layout` and `pageFileName()`\n  npm run build\nSee `npm test`',
  );
  expect(() =>
    checkGuide(read(guide).replace('`doctor`', '`deploy`')),
  ).toThrow();
});
