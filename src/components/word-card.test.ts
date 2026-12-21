import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ReviewDeck } from "@/components/review-deck";
import { WordCard } from "@/components/word-card";
import { PronunciationProvider } from "@/components/pronunciation";
import type { WordRow } from "@/lib/words";

vi.mock("@/components/sound-effects", () => ({
  useSoundEffects: () => ({ prepareSound: vi.fn(), playSound: vi.fn() }),
}));

const word: WordRow = {
  id: "word-1",
  word: "lucid",
  normalizedWord: "lucid",
  tag: "adjective",
  meaning: "Easy to understand.",
  synonyms: ["clear"],
  antonyms: ["opaque"],
  example: "A lucid explanation.",
  inASentence: "Her instructions were lucid.",
  imageUrl: "https://example.com/image.png",
  imageCaption: "A clear sky",
  nextReviewAt: "2026-01-01T00:00:00.000Z",
  reviewIntervalDays: 3,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("shared word card", () => {
  it("shows all word details in the revealed review card", () => {
    const html = renderToStaticMarkup(createElement(PronunciationProvider, null, createElement(WordCard, { word, review: true })));

    for (const text of [word.word, word.meaning, word.synonyms[0], word.antonyms[0], word.example, word.inASentence, word.imageCaption]) {
      expect(html).toContain(text);
    }
    expect(html).not.toContain("Next review:");
    expect(html).toContain('aria-label="Listen to lucid"');
    expect(html).toMatch(/class="word-slideshow-word"><h2>lucid<\/h2><div class="pronunciation pronunciation-compact"/);
  });

  it("keeps answers and images hidden before review reveal", () => {
    const html = renderToStaticMarkup(createElement(PronunciationProvider, null, createElement(ReviewDeck, { words: [word], dueCount: 1 })));

    expect(html).toContain("Tap to reveal");
    expect(html).toMatch(/class="review-word-row"><h2 class="review-word">lucid<\/h2><div class="pronunciation pronunciation-compact"/);
    expect(html).not.toContain(word.meaning);
    expect(html).not.toContain(word.imageUrl);
  });

  it("shows editing and review information when optional content is absent", () => {
    const html = renderToStaticMarkup(createElement(PronunciationProvider, null, createElement(WordCard, {
      word: { ...word, imageUrl: null, imageCaption: null, synonyms: [], antonyms: [] },
    })));

    expect(html).toContain("/words/word-1/edit");
    expect(html).toContain("Next review:");
    expect(html.match(/None saved\./g)).toHaveLength(2);
    expect(html).not.toContain("<figure");
  });
});
