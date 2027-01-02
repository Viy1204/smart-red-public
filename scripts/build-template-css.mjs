import { existsSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { fileURLToPath } from 'url';
import { BASE_STYLES, templates } from '../src/templates/gallery.ts';

const BASE_FILE = 'styles.css.base';
const OUT_FILE = 'styles.css';
const HOST_RULE_MARKER = ':host { display: block; background: transparent; }';

export function buildSharedCardCss(baseStyles = BASE_STYLES) {
  const baseStart = baseStyles.indexOf(HOST_RULE_MARKER);
  if (baseStart === -1) {
    throw new Error('BASE_STYLES is missing expected :host rule');
  }

  const sharedRules = baseStyles
    .slice(baseStart + HOST_RULE_MARKER.length)
    .replace(/[ \t]+$/gm, '')
    .trim();

  const marker = '/* CARD_MODIFIER_STYLES */';
  const markerIndex = sharedRules.indexOf(marker);
  if (markerIndex === -1) {
    return ['.sr-card {', sharedRules, '}'].join('\n');
  }
  const cardRules = sharedRules.slice(0, markerIndex).trim();
  const modifierRules = sharedRules.slice(markerIndex + marker.length).trim();
  return ['.sr-card {', cardRules, '}', modifierRules]
    .filter(Boolean)
    .join('\n');
}

export function extractTemplateStyles(template) {
  const raw = template.styles;

  if (!raw.includes(HOST_RULE_MARKER)) {
    throw new Error(
      `Template "${template.name}" is missing expected :host rule`,
    );
  }

  const templateStart = raw.indexOf(`.${template.cardClassName} {`);
  if (templateStart === -1) {
    throw new Error(
      `Template "${template.name}" is missing its card class rule`,
    );
  }

  return raw
    .slice(templateStart)
    .replace(/[ \t]+$/gm, '')
    .trim();
}

export function buildTemplateCss(
  templateList = templates,
  baseStyles = BASE_STYLES,
) {
  return [
    buildSharedCardCss(baseStyles),
    ...templateList.map(extractTemplateStyles),
  ].join('\n\n');
}

export function writeCssIfChanged(file, css) {
  if (existsSync(file) && readFileSync(file, 'utf8') === css) return false;
  writeFileSync(file, css);
  return true;
}

const isMain =
  import.meta.main ||
  (Boolean(process.argv[1]) &&
    resolve(process.argv[1]) === fileURLToPath(import.meta.url));

if (isMain) {
  const baseCss = readFileSync(BASE_FILE, 'utf-8');
  const generated = buildTemplateCss(templates, BASE_STYLES);
  const out = `${baseCss.trim()}\n\n/* Auto-generated template styles — do not edit by hand */\n\n${generated}\n`;
  const eol = baseCss.includes('\r\n') ? '\r\n' : '\n';
  const changed = writeCssIfChanged(OUT_FILE, out.replace(/\r?\n/g, eol));

  console.error(
    `${changed ? 'Wrote' : 'Verified'} ${OUT_FILE} (${(out.length / 1024).toFixed(1)}KB) from ${templates.length} templates`,
  );
}
