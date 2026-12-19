import { describe, expect, it } from "vitest";
import { stageResizeAction } from "../src/app/map/layout.js";

const base = { autoFit: true, compactChanged: false, undocking: false, compact: false };

describe("stageResizeAction", () => {
  it("refits while the camera is still auto-fitted", () => {
    expect(stageResizeAction(base)).toEqual({ autoFit: true, refit: true });
  });
  it("keeps a camera the user has moved", () => {
    expect(stageResizeAction({ ...base, autoFit: false })).toEqual({ autoFit: false, refit: false });
  });
  it("keeps the camera for the canvas uncovered by undocking the details panel", () => {
    expect(stageResizeAction({ ...base, undocking: true })).toEqual({ autoFit: true, refit: false });
  });
  it("returns to auto-fit when the drawer breakpoint is crossed", () => {
    expect(stageResizeAction({ ...base, autoFit: false, compactChanged: true, compact: true })).toEqual({ autoFit: true, refit: true });
    expect(stageResizeAction({ ...base, autoFit: false, compactChanged: true, undocking: true, compact: true })).toEqual({
      autoFit: true,
      refit: true,
    });
  });
});
