import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { openDelay, placeTip } from "../src/app/ui/tooltip-logic.js";

const view = { width: 1000, height: 600 };
const tip = { width: 200, height: 30 };
const control = (left: number, top: number, width = 30, height = 30) => ({ left, top, right: left + width, bottom: top + height });

describe("tooltip placement", () => {
  it("sits below the control, centered", () => {
    expect(placeTip(control(500, 100), tip, view)).toEqual({ left: 415, top: 136 });
  });

  it("goes above when there is no room below", () => {
    expect(placeTip(control(500, 560), tip, view)).toEqual({ left: 415, top: 524 });
  });

  it("keeps 8px to every edge of the window", () => {
    expect(placeTip(control(0, 100), tip, view).left).toBe(8);
    expect(placeTip(control(970, 100), tip, view).left).toBe(792);
    expect(placeTip(control(400, 0, 200, 600), tip, view).top).toBe(562);
  });

  it("uses the visible part of a control that reaches past the window", () => {
    expect(placeTip(control(-300, 100, 500, 60), tip, view).left).toBe(8);
    expect(placeTip(control(800, 100, 900, 60), tip, view).left).toBe(792);
  });
});

describe("tooltip delay", () => {
  it("waits for the pointer, but not for the keyboard", () => {
    expect(openDelay({ slow: false, keyboard: false, sinceClosed: Infinity })).toBe(400);
    expect(openDelay({ slow: false, keyboard: true, sinceClosed: Infinity })).toBe(0);
  });

  it("follows the last tip at once within 300ms", () => {
    expect(openDelay({ slow: false, keyboard: false, sinceClosed: 299 })).toBe(0);
    expect(openDelay({ slow: false, keyboard: false, sinceClosed: 300 })).toBe(400);
  });

  it("always waits longer for page names", () => {
    expect(openDelay({ slow: true, keyboard: false, sinceClosed: 0 })).toBe(700);
    expect(openDelay({ slow: true, keyboard: true, sinceClosed: Infinity })).toBe(700);
  });
});

it("no element in the app uses the browser's own title tip", () => {
  const app = new URL("../src/app/", import.meta.url);
  const found = globSync("**/*.tsx", { cwd: app }).flatMap((file) => {
    const source = readFileSync(new URL(file, app), "utf8");
    return [...source.matchAll(/\stitle=/g)].flatMap(({ index }) => {
      const tag = source.slice(0, index).match(/.*<([A-Za-z][\w.]*)/s)?.[1] ?? "";
      // A capitalized tag is a component, where title is a heading.
      const line = source.slice(0, index + 1).split("\n").length;
      return /^[a-z]/.test(tag) ? [`${file}:${line} <${tag} title> — use data-zwp-tip (l-design-system, components.md)`] : [];
    });
  });
  expect(found).toEqual([]);
});
