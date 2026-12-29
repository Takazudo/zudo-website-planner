import { readFile } from "node:fs/promises";
import type { IconCatalog } from "../app/boot.js";

/**
 * Builds the node icon catalog from the installed @takazudo/zudo-icons package.
 * Only the package's own SVG files are used; nothing user-supplied becomes markup.
 */
export async function buildIconCatalog(family: string): Promise<IconCatalog> {
  const { subjects } = await import("@takazudo/zudo-icons/metadata");
  const { isFamily } = await import("@takazudo/zudo-icons/validate");
  if (!isFamily(family))
    throw new Error(`planner.config.json の icons.family を確認してください。zudo-icons に ${family} というファミリーはありません。`);
  // Resolve the package export once. All drawings in a family are siblings,
  // and resolving each ID separately repeatedly traverses the large exports map.
  const familySvg = import.meta.resolve(`@takazudo/zudo-icons/styles/${family}/icons/home.svg`);
  const icons: IconCatalog["icons"] = {};
  for (const { id, label, aliases } of subjects) {
    const svg = (await readFile(new URL(`${id}.svg`, familySvg), "utf8")).trim();
    if (!svg.startsWith("<svg ")) throw new Error("Unexpected icon markup: " + id);
    icons[id] = {
      label: label.ja,
      terms: [label.en, ...aliases.ja, ...aliases.en].join(" ").toLowerCase(),
      svg: svg.replace("<svg ", '<svg class="zwp-icon-svg" aria-hidden="true" focusable="false" '),
    };
  }
  return { family, icons };
}

/** Subject ids used by the application chrome. */
const UI_ICON_IDS = [
  "sitemap",
  "notebook",
  "folder-tree",
  "search",
  "settings",
  "eye",
  "eye-off",
  "pen",
  "code",
  "moon",
  "sun",
  "monitor",
  "panel-left",
  "panel-right",
  "window",
  "minus",
  "plus",
  "close",
  "copy",
  "external-link",
  "chevron-down",
  "chevron-right",
  "chevron-left",
  "chevron-up",
  "layers",
  "zoom-in",
  "zoom-out",
  "fullscreen",
  "rows",
  "columns",
  "sliders",
  "download",
  "upload",
  "clipboard",
  "check",
  "alert",
  "error",
  "info",
  "refresh",
  "trash",
  "more",
  "grip",
  "move",
  "save",
  "history",
  "undo",
  "list",
  "home",
  "ban",
  "link",
  "type",
  "braces",
  "calculator",
  "command",
] as const;

export async function buildUiIcons(): Promise<Record<string, string>> {
  const glyph = (svg: string) => svg.replace('class="zwp-icon-svg"', 'class="zwp-glyph-svg"');
  const catalog = await buildIconCatalog("rounded");
  const icons: Record<string, string> = Object.fromEntries(UI_ICON_IDS.map((id) => [id, glyph(catalog.icons[id].svg)]));
  // The header's about button uses the fine-line info icon, chosen to match the documentation site.
  icons.about = glyph((await buildIconCatalog("fine-line")).icons.info.svg);
  return icons;
}
