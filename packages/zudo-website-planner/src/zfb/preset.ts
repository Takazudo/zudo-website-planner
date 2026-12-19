import { definePreset } from "@takazudo/zfb/config";
import { windTokens } from "./wind-tokens.js";

const PACKAGE = "@takazudo/zudo-website-planner";

/** ZFB preset: registers the planner plugin and the wind tokens its components use. */
export function plannerPreset() {
  return definePreset(PACKAGE, {
    plugins: [{ name: "./dist/zfb/zfb-plugin.js" }],
    wind: {
      spec: 1,
      reset: "owned-v1",
      dark: { attribute: "data-theme", value: "dark" },
      tokens: windTokens,
      sources: { packageRoots: ["./dist/app"] },
    },
  });
}
