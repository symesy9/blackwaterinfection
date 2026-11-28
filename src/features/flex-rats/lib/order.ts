export const RAT_TRAIT_KEYS = [
  "Backgrounds",
  "Clothing",
  "Eyes",
  "Factions",
  "Fur",
  "Head",
  "Mouth",
  "Hoodies",
  "Masks",
  "The Inner Eight",
  "1/1",
] as const;

export type RatTraitKey = (typeof RAT_TRAIT_KEYS)[number];

export const RAT_TRAIT_LABELS: Record<RatTraitKey, string> = {
  Backgrounds: "Background",
  Clothing: "Clothing",
  Eyes: "Eyes",
  Factions: "Faction",
  Fur: "Fur",
  Head: "Head",
  Mouth: "Mouth",
  Hoodies: "Hoodie",
  Masks: "Mask",
  "The Inner Eight": "Inner Eight",
  "1/1": "1/1",
};

export type RatTraitBook = Map<number, readonly string[]>;

export function parseTraitBook(value: unknown): RatTraitBook {
  const book: RatTraitBook = new Map();
  if (!value || typeof value !== "object") return book;
  const record = value as { keys?: unknown; byId?: unknown };
  const keys = Array.isArray(record.keys) ? record.keys.filter((key): key is string => typeof key === "string") : [];
  if (!record.byId || typeof record.byId !== "object") return book;
  for (const [id, traits] of Object.entries(record.byId as Record<string, unknown>)) {
    const tokenId = Number(id);
    if (!Number.isInteger(tokenId) || !Array.isArray(traits)) continue;
    const values = keys.map((_, index) => (typeof traits[index] === "string" ? traits[index].trim() : ""));
    book.set(tokenId, values);
  }
  return book;
}

export function traitValue(book: RatTraitBook, tokenId: number, key: RatTraitKey): string {
  const index = RAT_TRAIT_KEYS.indexOf(key);
  return book.get(tokenId)?.[index]?.trim() ?? "";
}

export function sortTokenIds(ids: readonly number[], key: "token" | RatTraitKey, book: RatTraitBook): number[] {
  return [...ids].sort((left, right) => {
    if (key !== "token") {
      const leftValue = traitValue(book, left, key);
      const rightValue = traitValue(book, right, key);
      if (!leftValue && rightValue) return 1;
      if (leftValue && !rightValue) return -1;
      const compared = leftValue.localeCompare(rightValue, undefined, { sensitivity: "base" });
      if (compared !== 0) return compared;
    }
    return left - right;
  });
}

/** Reorder the visible Rats and leave hidden ones in their slots. */
export function reorderVisible(
  order: readonly number[],
  hidden: ReadonlySet<number>,
  from: number,
  to: number,
): number[] {
  const visible = order.filter((id) => !hidden.has(id));
  if (from === to || from < 0 || to < 0 || from >= visible.length || to >= visible.length) return [...order];
  const next = [...visible];
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return [...order];
  next.splice(to, 0, moved);
  let cursor = 0;
  return order.map((id) => (hidden.has(id) ? id : next[cursor++]!));
}
