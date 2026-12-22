/** Folds case and full-width forms, so Ｆｉｔ and an ideographic space work like their half-width forms. */
const fold = (text: string) => text.normalize("NFKC").toLowerCase();

export interface Matchable {
  name: string;
  group?: string;
  keywords?: string;
}

/**
 * Items in which every word of the query occurs in the name, the group or the keywords. The best come
 * first: the exact name, the start of the name, inside the name, then the rest. Equals keep their order.
 */
export function matchItems<T extends Matchable>(items: readonly T[], query: string): T[] {
  const text = fold(query).trim().replace(/\s+/g, " ");
  if (!text) return [...items];
  const words = text.split(" ");
  return items
    .flatMap((item) => {
      const name = fold(item.name);
      const other = fold([item.group, item.keywords].filter(Boolean).join(" "));
      if (!words.every((word) => name.includes(word) || other.includes(word))) return [];
      const rank = name === text ? 0 : name.startsWith(text) ? 1 : words.every((word) => name.includes(word)) ? 2 : 3;
      return [{ item, rank }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}

/** Index after moving through a list that wraps around; -1 for an empty list. */
export function moveIndex(count: number, index: number, move: "next" | "prev" | "first" | "last"): number {
  if (count === 0) return -1;
  if (move === "first") return 0;
  if (move === "last") return count - 1;
  if (index < 0) return move === "next" ? 0 : count - 1;
  return (index + (move === "next" ? 1 : count - 1)) % count;
}
