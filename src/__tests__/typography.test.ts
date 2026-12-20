import { describe, expect, test } from "bun:test";
import { getActiveTypography, scaledHeadingSizes } from "../typography";

const baseSettings = {
  fontSize: 31,
  chromeFontSize: 22,
  template: "letter",
  theme: { textColor: "#ffffff", backgroundColor: "#000000", spacing: 30 },
} as any;

describe("getActiveTypography", () => {
  test("design templates keep their own palette but follow spacing", () => {
    for (const template of ["data-brief", "letter", "dossier"]) {
      const active = getActiveTypography({ ...baseSettings, template });
      expect(active.theme.textColor).toBeUndefined();
      expect(active.theme.backgroundColor).toBeUndefined();
      expect(active.theme.spacing).toBe(30);
      expect(active.fontSize).toBe(31);
    }
  });

  test("brand templates still take the global theme", () => {
    const active = getActiveTypography({ ...baseSettings, template: "claude" });
    expect(active.theme.textColor).toBe("#ffffff");
    expect(active.theme.backgroundColor).toBe("#000000");
  });

  test("a chosen palette applies to design templates too", () => {
    const active = getActiveTypography({
      ...baseSettings,
      template: "data-brief",
      paletteId: "tokyo-night",
    });
    expect(active.theme.textColor).toBe("#ffffff");
    expect(active.theme.backgroundColor).toBe("#000000");
    expect(active.theme.spacing).toBe(30);
  });
});

describe("scaledHeadingSizes", () => {
  test("keeps every heading level distinct and ordered", () => {
    for (const fontSize of [28, 36, 40, 48, 52]) {
      const sizes = scaledHeadingSizes(fontSize);
      for (let index = 1; index < sizes.length; index += 1) {
        expect(sizes[index]).toBeLessThan(sizes[index - 1]);
      }
      expect(sizes[0]).toBeGreaterThan(fontSize);
    }
  });
});
