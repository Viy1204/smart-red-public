import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { assertBudget, check, checkSource, limits, scan } from '../../scripts/check-comments.mjs';

const probes: [string, string, string[]][] = [
  ['ts', 'const a = "/* string */ //"; // end', ['// end']],
  ['mjs', "const a = 'https://example.invalid/a';", []],
  ['js', 'const a = `// raw ${1 /* actual */}`;', ['/* actual */']],
  ['ts', 'const a = `${`/* raw */ ${1 // nested\n}`}`', ['// nested']],
  ['cjs', '#!/usr/bin/env node\n/** doc */ module.exports = 1;', ['#!/usr/bin/env node', '/** doc */']],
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
  ['ts', '/*first*/\n// second\u2028// third', ['/*first*/', '// second', '// third']],
  ['jsx', 'const a = <A /* inner */ x="/* text */" />', ['/* inner */']],
  ['tsx', 'const a = <A // props\n x={1} />', ['// props']],
  ['tsx', 'const a = <><p>https://host /* text */</p>{/*child*/}</>', ['/*child*/']],
  ['tsx', 'const a = <A x={/*attr*/ /[/*]/} {...p} />', ['/*attr*/']],
  ['jsx', 'const a = <A> // raw\n /* visible */ </A>', []],
  ['tsx', 'const a = <A.B<C> /* generic */ />', ['/* generic */']],
  ['tsx', 'const a = <A></A> // trailing', ['// trailing']],
  ['ts', 'const css = `.a { content:"/* text */" } /* embedded */`', ['/* embedded */']],
  ['ts', 'const vars = `--bg: ${color}; /* var */`', ['/* var */']],
  ['ts', 'const raw = css`/* tagged */`', ['/* tagged */']],
  ['ts', 'const raw = html`<div><!-- html --></div>`', ['<!-- html -->']],
  ['ts', 'const html = `<style>.x{} /* s */</style><script>let n=1; // j\n</script>`', ['/* s */', '// j']],
  ['ts', 'const s = `literal // ignored /* untouched */`', []],
  ['css', 'a{content:"/* */";}/*css*/', ['/*css*/']],
  ['css.base', "a{content:'\\'/*text*/';} /* base */", ['/* base */']],
  ['css', 'a{background:url( /* lead */ "a/*file*/" /* tail */ )}', ['/* lead */', '/* tail */']],
  ['css', 'a{background:URL(/**/ /* next */ \'a//b\')}', ['/**/', '/* next */']],
  ['css', 'a{src:url(https://example.invalid/a/*b*/c)}', []],
  ['css', 'a{src:url(data:image/png;base64,a//b)}/* next */', ['/* next */']],
  ['css', 'a{src:url(x\\)/*data*/)} /* end */', ['/* end */']],
  ['css', '/*one\n two*/.a{--x:1;/*var*/}', ['/*one\n two*/', '/*var*/']],
  ['html', '<p title="<!-- attr -->"> // text</p><!-- yes -->', ['<!-- yes -->']],
  ['html', '<STYLE media="a>b">b { content:"/*" }/*c*/</STYLE>', ['/*c*/']],
  ['htm', '<script type="module">const a=/[/*]/; // js\n</script><!-- tail -->', ['// js', '<!-- tail -->']],
  ['html', '<script>const raw="<!-- literal -->";</script><style>/* two */</style>', ['/* two */']],
  ['html', '<textarea><!-- shown --></textarea><title><!-- text --></title>', []],
  ['html', '<script type="application/json">{"x":"//"}</script><!-- end -->', ['<!-- end -->']],
  ['html', '<script data-type="application/json">/* js */</script>', ['/* js */']],
  ['svg', '<svg><!-- first --><style>/* second */</style></svg>', ['<!-- first -->', '/* second */']],
  ['sh', '#!/bin/sh\necho "$# # literal" # end', ['#!/bin/sh', '# end']],
  ['bash', 'echo ${var#x} foo#bar; echo $((16#ff)) # ok', ['# ok']],
  ['sh', "cat <<'EOF'\n# text\nEOF\n# real", ['# real']],
  ['sh', 'echo "$(echo a # nested\n)"', ['# nested']],
  ['yaml', 'color: "#fff" # comment\ntext: hi#there', ['# comment']],
  ['yml', 'body: |\n  # literal\n# real', ['# real']],
  ['yaml', "text: 'it''s # literal'\n# tail", ['# tail']],
  ['toml', 'key = """# multi\n # literal""" # end', ['# end']],
  ['json', '{"key":"// literal"}', []],
];

for (const [index, [ext, code, expected]] of probes.entries()) {
  test('comment lexer ' + (index + 1) + ' .' + ext, () => {
    const file = 'sample.' + ext;
    expect(scan(file, code).map(({ start, end }) => code.slice(start, end))).toEqual(expected);
    if (expected.length) expect(() => checkSource(file, code)).toThrow('unapproved comment');
    else expect(checkSource(file, code).count).toBe(0);
  });
}

test('workflow run blocks and quoted commands expose shell comments', () => {
  const code = 'run: |\n  echo ok # shell\nrun: "echo hi # inline"\n';
  expect(scan('.github/workflows/example.yml', code).map(({ start, end }) => code.slice(start, end)))
    .toEqual(['# shell', '# inline']);
});

test('approved text is bound to one path and occurrence', () => {
  const file = 'src/templates/cover-styles.ts';
  const marker = 'const styles = `/* CARD_MODIFIER_STYLES */`;';
  expect(checkSource(file, marker)).toEqual({ count: 1, lines: 1 });
  expect(() => checkSource(file, marker + marker)).toThrow('unapproved');
  expect(() => checkSource(file, marker.replace('CARD', 'CARDS'))).toThrow('unapproved');
  expect(() => checkSource('fake.ts', marker)).toThrow('unapproved');
});

test('missing dependencies, malformed inputs and both budget overflows fail closed', () => {
  expect(() => check('absent-node-modules')).toThrow('node_modules/typescript');
  expect(() => scan('x.css', '/*')).toThrow();
  expect(() => scan('x.ts', 'const a = ')).toThrow();
  expect(() => scan('x.json', '{/*x*/}')).toThrow();
  expect(() => assertBudget({ ...limits, files: 0 })).toThrow();
  expect(() => assertBudget({ ...limits, files: 1, count: limits.count + 1 })).toThrow();
  expect(() => assertBudget({ ...limits, files: 1, lines: limits.lines + 1 })).toThrow();
});

test('repository comment ratchet passes under local Node', () => {
  const run = spawnSync('node', ['scripts/check-comments.mjs'], { encoding: 'utf8', timeout: 30000 });
  expect(run.status, run.stderr || run.error?.message).toBe(0);
  expect(run.stdout).toMatch(/^SMART_RED_COMMENTS_PASS \d+\/\d+ comments \d+\/\d+ lines [1-9]\d* files\s*$/);
  console.log(run.stdout.trim());
}, 35000);
