import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { windTokens } from "../src/zfb/wind-tokens.js";

const css = readFileSync(new URL("../styles/tokens.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = [...css.matchAll(/(--zwp-[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => ({ name, value }));
const isPalette = (name: string) => name.startsWith("--zwp-palette-");

// The CSS linters skip custom property definitions, so raw colors behind a token are checked here.
describe("design tokens", () => {
  it("keeps raw colors in the palette", () => {
    const rawColor = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
    expect(tokens.filter(({ name }) => isPalette(name)).length).toBeGreaterThan(0);
    expect(tokens.filter(({ name, value }) => !isPalette(name) && rawColor.test(value))).toEqual([]);
  });

  it("defines every token that another token or a wind utility refers to", () => {
    const defined = new Set(tokens.map(({ name }) => name));
    const used = [css, JSON.stringify(windTokens)].flatMap((text) => [...text.matchAll(/var\((--zwp-[\w-]+)/g)].map(([, name]) => name));
    expect(used.filter((name) => !defined.has(name))).toEqual([]);
  });
});
