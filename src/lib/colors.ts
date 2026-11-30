const PALETTE = ["pink", "blue", "purple", "teal", "orange", "yellow", "green", "red", "magenta", "cyan"] as const;
export type TileColor = (typeof PALETTE)[number];

const TAG_COLORS: Record<string, TileColor> = {
  noun: "pink",
  verb: "blue",
  adjective: "purple",
  adverb: "teal",
  pronoun: "orange",
  preposition: "yellow",
  conjunction: "green",
  interjection: "red",
  idiom: "magenta",
  phrase: "cyan",
};

/** Stable colour for a word tile: by tag when present, otherwise hashed from the spelling. */
export function tileColor(tag: string | null | undefined, seed: string): TileColor {
  if (tag && TAG_COLORS[tag]) return TAG_COLORS[tag];
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return PALETTE[hash % PALETTE.length];
}
