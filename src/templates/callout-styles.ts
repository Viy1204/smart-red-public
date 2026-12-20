// Shared Obsidian Callout styles adapted to every template's semantic CSS tokens.
// Intentionally avoids color-mix() and nested box borders so cards stay crisp
// across Shadow DOM previews, light/dark palettes, and rasterized PNG exports.
export const CALLOUT_STYLES = `
.sr-callout {
  --callout-accent: var(--accent);
  --callout-bg: var(--quote-bg);
  margin: var(--para-gap, 28px) 0;
  padding: 20px 26px;
  border: 0;
  border-left: 4px solid var(--callout-accent);
  background: var(--callout-bg);
  color: var(--body);
}
.sr-callout-tip {
  --callout-accent: var(--callout-tip, var(--accent));
  --callout-bg: var(--callout-tip-bg, rgba(46, 160, 114, 0.08));
}
.sr-callout-warning {
  --callout-accent: var(--callout-warning, var(--heading));
  --callout-bg: var(--callout-warning-bg, rgba(217, 138, 43, 0.1));
}
.sr-callout-note {
  --callout-accent: var(--callout-note, var(--accent));
  --callout-bg: var(--callout-note-bg, var(--quote-bg));
}
.sr-callout-quote {
  --callout-accent: var(--callout-quote, var(--muted));
  --callout-bg: var(--callout-quote-bg, var(--quote-bg));
  border-left-color: var(--callout-accent, var(--rule));
}
.sr-callout-title {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  font-family: var(--caption, var(--display, inherit));
  font-size: 0.78em;
  font-weight: 700;
  line-height: 1.32;
  letter-spacing: 0.02em;
  color: var(--callout-accent);
  text-transform: none;
}
.sr-callout-title + .sr-callout-body {
  margin-top: 8px;
}
.sr-callout-body {
  margin: 0;
  font-size: 0.92em;
  line-height: 1.55;
  color: var(--body);
}
.sr-callout-quote .sr-callout-body {
  font-family: var(--display, inherit);
}
.sr-callout-body > p {
  margin: 0 0 0.55em;
  color: inherit;
}
.sr-callout-body > p:last-child {
  margin-bottom: 0;
}
`;
