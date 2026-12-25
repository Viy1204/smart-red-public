// Shared CSS for the 3 cover layout modes: classic, poster, split.
// Uses only concrete template custom properties (no color-mix, no transition: all).
export const COVER_LAYOUT_STYLES = `
.cover-title-line {
  display: block;
}
.cover-title-line.is-measuring-nowrap {
  white-space: nowrap;
}
.cover-series {
  font-family: var(--body-font);
  font-size: 24px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.14em;
  color: var(--muted);
  text-transform: uppercase;
}
.cover-subtitle {
  margin: 0;
  font-family: var(--body-font);
  font-size: 32px;
  font-weight: 400;
  line-height: 1.5;
  color: var(--muted);
  max-width: 820px;
  overflow-wrap: anywhere;
}

.cover-flow mark.cover-highlight {
  background: var(--cover-highlight-bg, var(--highlight-color, var(--accent-soft)));
  color: var(--cover-highlight-ink, var(--strong-color, var(--heading)));
  padding: 0 0.14em;
  margin: 0;
  border-radius: 6px;
}

/* CARD_MODIFIER_STYLES */
/* --- classic (经典居中) --- */
.sr-card.cover-layout-classic .cover-series {
  text-align: center;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--rule);
  margin-bottom: 24px;
}
.sr-card.cover-layout-classic .cover-title-box {
  align-items: center;
  text-align: center;
}
.sr-card.cover-layout-classic .cover-title {
  line-height: 1.24;
  letter-spacing: 0;
  font-weight: 800;
}
.sr-card.cover-layout-classic .cover-underline {
  width: 112px;
  height: 5px;
  margin: 40px auto 0;
  background: var(--accent);
}
.sr-card.cover-layout-classic .cover-subtitle {
  text-align: center;
  margin: 28px auto 0;
}
.sr-card.cover-layout-classic .cover-profile {
  justify-content: flex-start;
  padding-top: 24px;
}

/* --- poster (满幅海报大字) --- */
.sr-card.is-cover.cover-layout-poster {
  padding: 76px 72px 88px;
}
.sr-card.is-cover.cover-layout-poster .cover-flow::before {
  content: none;
  display: none;
}
.sr-card.cover-layout-poster .cover-series {
  padding-bottom: 20px;
  border-bottom: 2px solid var(--rule);
  margin-bottom: 0;
  color: var(--chrome);
}
.sr-card.is-cover.cover-layout-poster .cover-title-box {
  justify-content: center;
  align-items: flex-start;
  text-align: left;
  padding: 24px 0 84px;
}
.sr-card.is-cover.cover-layout-poster .cover-title {
  line-height: 1.20;
  letter-spacing: 0;
  font-weight: 800;
}
.sr-card.is-cover.cover-layout-poster .cover-underline {
  width: 140px;
  height: 6px;
  margin: 44px 0 28px;
  background: var(--accent);
}
.sr-card.cover-layout-poster .cover-subtitle {
  font-size: 34px;
  line-height: 1.5;
  text-align: left;
}
.sr-card.cover-layout-poster .cover-profile {
  padding-top: 24px;
  justify-content: flex-start;
}

/* --- split (上下色块分割) --- */
.sr-card.is-cover.cover-layout-split {
  padding: 0;
}
.sr-card.is-cover.cover-layout-split .cover-flow::before {
  content: none;
  display: none;
}
.sr-card.cover-layout-split .cover-flow {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 0;
}
.sr-card.cover-layout-split .cover-split-hero {
  position: relative;
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 72px 80px 64px;
  background: var(--accent);
  color: var(--cover-paper, var(--paper));
  overflow: hidden;
}
.sr-card.cover-layout-split .cover-split-hero.has-media {
  flex: 0 0 600px;
  padding: 0;
  background: var(--accent-soft);
}
.sr-card.cover-layout-split .cover-split-media {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.sr-card.cover-layout-split .cover-split-hero .cover-series {
  color: var(--cover-paper, var(--paper));
  padding-bottom: 20px;
  border-bottom: 1px solid var(--cover-paper, var(--paper));
  opacity: 0.92;
}
.sr-card.cover-layout-split .cover-split-hero.has-media .cover-series {
  position: absolute;
  top: 48px;
  left: 64px;
  z-index: 2;
  padding: 10px 20px;
  border-bottom: none;
  background: var(--heading);
  color: var(--cover-paper, var(--paper));
  opacity: 1;
}
.sr-card.cover-layout-split .cover-split-hero .cover-title-box {
  flex: 1 1 auto;
  min-height: 0;
  justify-content: flex-end;
  align-items: flex-start;
  text-align: left;
  padding-bottom: 0;
}
.sr-card.cover-layout-split .cover-split-hero .cover-title {
  color: var(--cover-paper, var(--paper));
  line-height: 1.20;
  letter-spacing: 0;
  font-weight: 800;
}
.sr-card.cover-layout-split .cover-split-body {
  flex: 0 0 460px;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 52px 80px 88px;
  background: var(--cover-paper, var(--paper));
  color: var(--heading);
  border-top: 3px solid var(--accent);
}
.sr-card.cover-layout-split .cover-split-body.has-title {
  flex: 1 1 0;
  padding: 56px 80px 88px;
}
.sr-card.cover-layout-split .cover-split-body .cover-title-box {
  flex: 1 1 auto;
  min-height: 0;
  justify-content: flex-start;
  align-items: flex-start;
  text-align: left;
  padding-bottom: 24px;
}
.sr-card.cover-layout-split .cover-split-body .cover-title {
  color: var(--heading);
  line-height: 1.20;
  letter-spacing: 0;
  font-weight: 800;
}
.sr-card.cover-layout-split .cover-split-body .cover-underline {
  width: 96px;
  height: 4px;
  margin: 32px 0 24px;
  background: var(--accent);
}
.sr-card.cover-layout-split .cover-split-body .cover-subtitle {
  font-size: 34px;
  line-height: 1.5;
  color: var(--body);
  max-width: 860px;
}
.sr-card.cover-layout-split .cover-split-body .cover-profile {
  margin-top: auto;
  padding-top: 24px;
  justify-content: flex-start;
}
`;
