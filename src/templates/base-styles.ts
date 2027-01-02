import { COVER_LAYOUT_STYLES } from "./cover-styles";
import { CALLOUT_STYLES } from "./callout-styles";

export const BASE_STYLES = `
:host { display: block; background: transparent; }
* { box-sizing: border-box; }
a { color: inherit; text-decoration: none; border-bottom: 2px solid currentColor; padding-bottom: 2px; }
strong { font-weight: 800; color: var(--strong-color, inherit); }
mark:where(:not(.cover-highlight)) {
  background: linear-gradient(transparent 42%, var(--highlight-color, rgba(255, 208, 0, 0.28)) 42%, var(--highlight-color, rgba(255, 208, 0, 0.28)) 96%, transparent 96%);
  color: inherit;
  padding: 0.06em 0;
  margin: 0;
  border-radius: 2px;
}
em { font-style: italic; }
del { opacity: 0.62; }
code {
  font-family: var(--mono);
  font-size: 0.84em;
  padding: 0.08em 0.34em;
  border: 1px solid var(--hairline);
  background: var(--inline-code-bg);
  color: var(--accent);
}
.article-flow {
  position: relative;
  z-index: 2;
  height: 100%;
  overflow: hidden;
}
.article-flow > *:first-child { margin-top: 0; }
h1, h2, h3, h4, h5, h6 {
  font-family: var(--display);
  color: var(--heading);
  text-wrap: balance;
  letter-spacing: 0;
}
h1 { font-size: var(--h1); line-height: 1.08; margin: 52px 0 30px; color: var(--h1-color, var(--heading)); }
h2 { font-size: var(--h2); line-height: 1.14; margin: 46px 0 24px; color: var(--h2-color, var(--heading)); }
h3 { font-size: var(--h3); line-height: 1.22; margin: 36px 0 20px; color: var(--h3-color, var(--heading)); }
h4, h5, h6 { font-size: var(--h4); line-height: 1.28; margin: 30px 0 18px; }
p {
  margin: 0 0 var(--para-gap);
  color: var(--body);
  line-height: var(--line-height, inherit);
  letter-spacing: var(--letter-spacing, inherit);
}
blockquote {
  margin: 30px 0;
  padding: 24px 28px;
  font-family: var(--display);
  font-size: var(--quote-size);
  line-height: 1.42;
  color: var(--quote);
  background: var(--quote-bg);
  border: 1px solid var(--hairline);
}
ul, ol {
  margin: 0 0 var(--para-gap);
  padding-left: 0;
  list-style: none;
}
li {
  position: relative;
  margin: 0 0 14px;
  padding-left: 42px;
  color: var(--body);
  line-height: var(--line-height, inherit);
  letter-spacing: var(--letter-spacing, inherit);
}
ul li::before {
  content: "";
  position: absolute;
  left: 8px;
  top: 0.72em;
  width: 14px;
  height: 14px;
  background: var(--accent);
}
ol { counter-reset: item; }
ol li { counter-increment: item; }
ol li::before {
  content: counter(item, decimal-leading-zero);
  position: absolute;
  left: 0;
  top: 0.08em;
  font-family: var(--mono);
  font-size: 0.62em;
  color: var(--accent);
}
.task-item {
  display: flex;
  gap: 14px;
  padding-left: 0;
  align-items: flex-start;
}
.task-item::before { display: none; }
.task-box {
  flex: 0 0 30px;
  width: 30px;
  height: 30px;
  margin-top: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 2px solid var(--accent);
  color: var(--accent);
  font-size: 21px;
  line-height: 1;
}
hr {
  border: 0;
  border-top: 2px solid var(--rule);
  margin: 34px 0;
}
.wikilink {
  color: var(--accent);
  border-bottom: 2px solid var(--accent-soft);
}
.image-block {
  margin: 26px 0 28px;
}
.image-block img {
  display: block;
  margin: 0 auto;
  max-width: 100%;
  max-height: 960px;
  width: 100%;
  height: auto;
  object-fit: contain;
  border: 1px solid var(--hairline);
  background: var(--image-bg);
}
.image-block img::before { content: ""; }
.image-block figcaption {
  margin-top: 10px;
  color: var(--muted);
  font-size: 22px;
  font-family: var(--caption);
}
.math-block,
.mermaid-block {
  margin: 26px 0 28px;
  padding: 20px 22px;
  display: flex;
  justify-content: center;
  align-items: center;
  background: var(--quote-bg);
  border: 1px solid var(--hairline);
}
.math-block img,
.mermaid-block img {
  display: block;
  margin: 0 auto;
  max-width: 100%;
  max-height: 960px;
  height: auto;
  object-fit: contain;
}
.math-block-svg,
.mermaid-block-svg {
  max-width: 100%;
  overflow: hidden;
  display: flex;
  justify-content: center;
}
.sr-inline-math {
  display: inline-block;
  vertical-align: middle;
  margin: 0 2px;
  line-height: 1;
}
.sr-inline-math svg {
  display: inline-block;
  max-width: 100%;
  height: auto;
}
.sr-inline-math-fallback {
  border: 1px dashed var(--accent);
}
.sr-render-fallback {
  margin: 26px 0 28px;
  border: 1px dashed var(--accent);
  background: var(--quote-bg);
  color: var(--body);
}
.sr-render-fallback figcaption {
  padding: 12px 18px 10px;
  border-bottom: 1px dashed var(--hairline);
  color: var(--accent);
  font-family: var(--mono);
  font-size: 19px;
}
.sr-render-fallback pre {
  margin: 0;
  padding: 16px 18px;
  font-family: var(--mono);
  font-size: 22px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}
.sr-render-fallback code {
  border: 0;
  padding: 0;
  background: transparent;
  color: inherit;
  font-size: inherit;
}
table {
  width: 100%;
  border-collapse: collapse;
  margin: 26px 0 30px;
  font-size: 25px;
  line-height: 1.42;
  color: var(--body);
}
th, td {
  border: 1px solid var(--hairline);
  padding: 14px 16px;
  vertical-align: top;
}
th {
  color: var(--heading);
  background: var(--table-head);
  font-family: var(--caption);
  font-weight: 800;
}
.code-block {
  margin: 28px 0 30px;
  border: 1px solid var(--hairline);
  background: var(--code-bg);
  color: var(--code);
}
.code-block figcaption {
  padding: 13px 18px 10px;
  border-bottom: 1px solid var(--hairline);
  color: var(--accent);
  font-family: var(--mono);
  font-size: 19px;
  letter-spacing: 0;
}
.code-block pre {
  margin: 0;
  padding: 18px;
  overflow: hidden;
  font-family: var(--mono);
  font-size: 22px;
  line-height: 1.55;
  white-space: pre-wrap;
}
.code-line {
  display: grid;
  grid-template-columns: 48px 1fr;
  gap: 16px;
}
.line-num {
  color: var(--muted);
  text-align: right;
  user-select: none;
}
.card-chrome {
  position: absolute;
  z-index: 3;
  left: var(--pad-x, var(--pad));
  right: var(--pad-x, var(--pad));
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-family: var(--caption);
  font-size: var(--chrome-size, 22px);
  line-height: 1;
  color: var(--chrome);
  text-transform: var(--chrome-transform, uppercase);
  gap: 24px;
}
.card-chrome.top {
  top: calc(34px + var(--top-safe, 0px));
  padding-bottom: 16px;
  border-bottom: var(--chrome-rule, 1px) solid var(--rule);
}
.card-chrome.bottom {
  bottom: 34px;
  padding-top: 16px;
  border-top: var(--chrome-rule, 1px) solid var(--rule);
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 22px;
}
.card-chrome.bottom > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.article-title-chrome {
  min-width: 0;
  max-width: 520px;
  text-align: right;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--chrome-title-size, var(--chrome-size, 22px));
  line-height: var(--chrome-title-lh, inherit);
  white-space: var(--chrome-title-wrap, nowrap);
  display: var(--chrome-title-display, block);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: var(--chrome-title-lines, 1);
}
.profile-chrome {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  gap: 18px;
  text-transform: none;
}
.profile-avatar {
  width: calc(var(--chrome-size, 22px) * 2.9);
  height: calc(var(--chrome-size, 22px) * 2.9);
  object-fit: cover;
  border: 1px solid var(--hairline);
  background: var(--image-bg);
  border-radius: 14px;
}
.profile-avatar.is-round {
  border-radius: 50%;
}
.profile-copy {
  display: inline-flex;
  flex-direction: column;
  min-width: 0;
  gap: 5px;
  line-height: 1.3;
}
.profile-nameline {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  gap: 9px;
}
.profile-name {
  flex: 0 1 auto;
  max-width: 420px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: calc(var(--chrome-size, 22px) + 4px);
  font-weight: 800;
  color: var(--heading);
}
.verified-badge {
  flex: 0 0 auto;
  width: calc(var(--chrome-size, 22px) + 6px);
  height: calc(var(--chrome-size, 22px) + 6px);
  display: block;
}
.profile-handle {
  max-width: 440px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: calc(var(--chrome-size, 22px) - 1px);
  color: var(--chrome);
}
.profile-subtitle {
  max-width: 430px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: calc(var(--chrome-size, 22px) - 4px);
  color: var(--chrome);
}
.continuation-hint {
  color: var(--accent);
  font-family: var(--caption);
  font-size: calc(var(--chrome-size, 22px) - 2px);
  text-transform: none;
}
.cover-flow {
  position: relative;
  z-index: 2;
  height: 100%;
  display: flex;
  flex-direction: column;
}
.cover-title-box {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding-bottom: 8%;
}
.cover-title {
  margin: 0;
  font-family: var(--display);
  font-weight: 900;
  color: var(--h1-color, var(--heading));
  line-height: 1.26;
  letter-spacing: 0;
  text-wrap: normal;
  display: block;
  overflow: visible;
}
.cover-underline {
  width: 220px;
  height: 20px;
  margin-top: 44px;
  background: var(--accent);
}
.cover-profile {
  display: flex;
  align-items: center;
  gap: 24px;
}
.cover-avatar {
  width: 104px;
  height: 104px;
  object-fit: cover;
  border: 1px solid var(--hairline);
  background: var(--image-bg);
  border-radius: 22px;
}
.cover-avatar.is-round { border-radius: 50%; }
.cover-profile-copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.cover-profile-name {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  font-size: 34px;
  font-weight: 800;
  color: var(--heading);
}
.cover-profile-name .verified-badge {
  width: 36px;
  height: 36px;
}
.cover-profile-handle {
  font-size: 26px;
  color: var(--chrome);
}
${CALLOUT_STYLES}
${COVER_LAYOUT_STYLES}
.sr-card.is-quote-card .article-flow {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 80px 72px;
}
.sr-card.is-quote-card .article-flow blockquote {
  font-size: clamp(44px, 1.48em, 56px);
  line-height: 1.52;
  border: 0;
  border-left: 6px solid var(--accent);
  background: transparent;
  padding: 14px 0 14px 36px;
  margin: 0;
  color: var(--heading);
}
`;
