import { defineConfig } from "@takazudo/zfb/config";
import { plannerPreset } from "@takazudo/zudo-website-planner/preset";

export default defineConfig({
  presets: [plannerPreset()],
});
