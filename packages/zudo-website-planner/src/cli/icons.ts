import { buildIconCatalog } from "../zfb/icons.js";

export interface IconListEntry {
  id: string;
  ja: string;
  en: string;
}

/** Node icon ids for a zudo-icons family, from the same catalog the planner embeds. */
export async function listIcons(family: string): Promise<IconListEntry[]> {
  const { subjects } = await import("@takazudo/zudo-icons/metadata");
  const { isFamily } = await import("@takazudo/zudo-icons/validate");
  if (!isFamily(family)) throw new Error(`zudo-icons に ${family} というファミリーはありません。`);
  const catalog = await buildIconCatalog(family);
  return subjects.filter(({ id }) => Object.hasOwn(catalog.icons, id)).map(({ id, label }) => ({ id, ja: label.ja, en: label.en }));
}
