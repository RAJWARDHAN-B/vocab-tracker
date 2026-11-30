import { z } from "zod";
import { normalizeWord } from "@/lib/validation";

export const PRACTICE_MAX_QUESTIONS = 10;
export const PRACTICE_ANSWER_MAX_LENGTH = 400;
const TILE_MAX_GRAPHEMES = 14;
const CHOICE_COUNT = 4;
const CHOICE_IDS = ["a", "b", "c", "d"] as const;

export const EXERCISE_TYPES = [
  "meaning_choice",
  "word_choice",
  "spelling",
  "sentence_completion",
  "synonym_choice",
  "antonym_choice",
  "picture_choice",
] as const;
export type ExerciseType = (typeof EXERCISE_TYPES)[number];

export type PracticeWord = {
  id: string;
  word: string;
  tag: string | null;
  meaning: string;
  synonyms: string[];
  antonyms: string[];
  inASentence: string;
  imageUrl: string | null;
  imageCaption: string | null;
};

export type Rng = () => number;

/** Deterministic PRNG (mulberry32) so a persisted seed reproduces the same shuffle. */
export function seededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

/** Comparison key for answers and choices: NFKC, lowercase, trimmed, collapsed whitespace. */
export function normalizeText(value: string) {
  return normalizeWord(value).replace(/\s+/gu, " ");
}

/** Meaning comparison additionally ignores trailing punctuation so "Brief." equals "brief". */
function normalizeMeaning(value: string) {
  return normalizeText(value).replace(/[\s.!?;:,]+$/u, "");
}

export function graphemes(value: string) {
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  return Array.from(segmenter.segment(value), ({ segment }) => segment);
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Finds the single whole-word, case-insensitive occurrence of `word` in `sentence`.
 * Returns null when there is no match or more than one.
 */
export function findExactOccurrence(sentence: string, word: string) {
  const target = word.trim().normalize("NFC");
  const text = sentence.normalize("NFC");
  if (!target) return null;
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}\\p{M}_'’-])${escapeRegExp(target)}(?![\\p{L}\\p{N}\\p{M}_'’-])`,
    "giu",
  );
  const matches = [...text.matchAll(pattern)];
  if (matches.length !== 1) return null;
  const start = matches[0].index ?? 0;
  return {
    before: text.slice(0, start),
    match: matches[0][0],
    after: text.slice(start + matches[0][0].length),
  };
}

function isHttpsUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Snapshot shape (versioned, persisted). Answer keys never leave the server.
// ---------------------------------------------------------------------------

const choiceSchema = z.object({
  id: z.enum(CHOICE_IDS),
  label: z.string(),
  imageUrl: z.string().optional(),
  alt: z.string().optional(),
});

const feedbackSchema = z.object({
  word: z.string(),
  tag: z.string().nullable(),
  meaning: z.string(),
  sentence: z.string().optional(),
  expected: z.string(),
});

export const questionSnapshotSchema = z.object({
  version: z.literal(1),
  type: z.enum(EXERCISE_TYPES),
  tag: z.string().nullable(),
  prompt: z.object({
    instruction: z.string(),
    text: z.string().optional(),
    before: z.string().optional(),
    after: z.string().optional(),
  }),
  choices: z.array(choiceSchema).optional(),
  tiles: z.array(z.object({ id: z.string(), value: z.string() })).optional(),
  answer: z.union([
    z.object({ kind: z.literal("choice"), choiceId: z.enum(CHOICE_IDS) }),
    z.object({ kind: z.literal("text"), text: z.string() }),
  ]),
  feedback: feedbackSchema,
});

export type QuestionSnapshot = z.infer<typeof questionSnapshotSchema>;
export type QuestionDraft = { wordId: string; snapshot: QuestionSnapshot };

export type PublicQuestion = Omit<QuestionSnapshot, "answer" | "feedback" | "version"> & {
  id: string;
  position: number;
  inputMode: "choice" | "text";
  inputMaxLength?: number;
};

export function toPublicQuestion(
  id: string,
  position: number,
  snapshot: QuestionSnapshot,
): PublicQuestion {
  return {
    id,
    position,
    type: snapshot.type,
    tag: snapshot.tag,
    prompt: snapshot.prompt,
    ...(snapshot.choices ? { choices: snapshot.choices } : {}),
    ...(snapshot.tiles ? { tiles: snapshot.tiles } : {}),
    inputMode: snapshot.answer.kind,
    ...(snapshot.answer.kind === "text"
      ? { inputMaxLength: Math.min(PRACTICE_ANSWER_MAX_LENGTH, snapshot.answer.text.length * 3 + 10) }
      : {}),
  };
}

export const submittedAnswerSchema = z.union([
  z.object({ choiceId: z.enum(CHOICE_IDS) }).strict(),
  z.object({ text: z.string().max(PRACTICE_ANSWER_MAX_LENGTH) }).strict(),
]);
export type SubmittedAnswer = z.infer<typeof submittedAnswerSchema>;

export function gradeAnswer(snapshot: QuestionSnapshot, answer: SubmittedAnswer) {
  if (snapshot.answer.kind === "choice") {
    if (!("choiceId" in answer)) return null;
    return answer.choiceId === snapshot.answer.choiceId ? "correct" : "incorrect";
  }
  if (!("text" in answer)) return null;
  return normalizeText(answer.text) === normalizeText(snapshot.answer.text)
    ? "correct"
    : "incorrect";
}

// ---------------------------------------------------------------------------
// Question builders. Each returns null when the data cannot support a single,
// unambiguous correct answer.
// ---------------------------------------------------------------------------

function feedbackFor(word: PracticeWord, expected: string, sentence?: string) {
  return {
    word: word.word,
    tag: word.tag,
    meaning: word.meaning,
    expected,
    ...(sentence ? { sentence } : {}),
  };
}

/** Picks distractors preferring the target's tag, and never two with the same key. */
function pickDistractors(
  target: PracticeWord,
  pool: PracticeWord[],
  rng: Rng,
  usedKeys: Set<string>,
  keyOf: (word: PracticeWord) => string,
  accept: (word: PracticeWord) => boolean = () => true,
) {
  const candidates = shuffle(
    pool.filter((word) => word.id !== target.id && accept(word)),
    rng,
  );
  const sameTag = candidates.filter((word) => target.tag && word.tag === target.tag);
  const others = candidates.filter((word) => !(target.tag && word.tag === target.tag));
  const picked: PracticeWord[] = [];
  for (const word of [...sameTag, ...others]) {
    const key = keyOf(word);
    if (!key || usedKeys.has(key)) continue;
    usedKeys.add(key);
    picked.push(word);
    if (picked.length === CHOICE_COUNT - 1) return picked;
  }
  return null;
}

function assembleChoices(
  correct: Omit<z.infer<typeof choiceSchema>, "id">,
  distractors: Omit<z.infer<typeof choiceSchema>, "id">[],
  rng: Rng,
) {
  const ordered = shuffle([{ choice: correct, isAnswer: true }, ...distractors.map((choice) => ({ choice, isAnswer: false }))], rng);
  const choices = ordered.map(({ choice }, index) => ({ ...choice, id: CHOICE_IDS[index] }));
  const correctIndex = ordered.findIndex((entry) => entry.isAnswer);
  return { choices, choiceId: CHOICE_IDS[correctIndex] };
}

function buildMeaningChoice(target: PracticeWord, pool: PracticeWord[], rng: Rng): QuestionSnapshot | null {
  const targetKey = normalizeMeaning(target.meaning);
  if (!targetKey) return null;
  const distractors = pickDistractors(target, pool, rng, new Set([targetKey]), (w) => normalizeMeaning(w.meaning));
  if (!distractors) return null;
  const { choices, choiceId } = assembleChoices(
    { label: target.meaning },
    distractors.map((w) => ({ label: w.meaning })),
    rng,
  );
  return {
    version: 1,
    type: "meaning_choice",
    tag: target.tag,
    prompt: { instruction: "What does this word mean?", text: target.word },
    choices,
    answer: { kind: "choice", choiceId },
    feedback: feedbackFor(target, target.meaning),
  };
}

function wordChoiceDistractors(target: PracticeWord, pool: PracticeWord[], rng: Rng) {
  const meaningKey = normalizeMeaning(target.meaning);
  return pickDistractors(
    target,
    pool,
    rng,
    new Set([normalizeText(target.word)]),
    (w) => normalizeText(w.word),
    // A distractor sharing the prompt's meaning would be a second valid answer.
    (w) => normalizeMeaning(w.meaning) !== meaningKey,
  );
}

function buildWordChoice(target: PracticeWord, pool: PracticeWord[], rng: Rng): QuestionSnapshot | null {
  if (!normalizeMeaning(target.meaning)) return null;
  const distractors = wordChoiceDistractors(target, pool, rng);
  if (!distractors) return null;
  const { choices, choiceId } = assembleChoices(
    { label: target.word },
    distractors.map((w) => ({ label: w.word })),
    rng,
  );
  return {
    version: 1,
    type: "word_choice",
    tag: target.tag,
    prompt: { instruction: "Which word matches this meaning?", text: target.meaning },
    choices,
    answer: { kind: "choice", choiceId },
    feedback: feedbackFor(target, target.word),
  };
}

export function buildSpelling(target: PracticeWord, rng: Rng, allowTextOnly = true): QuestionSnapshot | null {
  const spelling = target.word.trim();
  if (!spelling) return null;
  const letters = graphemes(spelling);
  const tileable =
    !/\s/u.test(spelling) && letters.length >= 2 && letters.length <= TILE_MAX_GRAPHEMES;
  if (!tileable && !allowTextOnly) return null;
  let tiles: { id: string; value: string }[] | undefined;
  if (tileable) {
    const withIds = letters.map((value, index) => ({ id: `t${index}`, value }));
    let shuffled = shuffle(withIds, rng);
    // Avoid presenting the tiles already in the answer order when possible.
    for (let attempt = 0; attempt < 5 && shuffled.map((t) => t.value).join("") === spelling; attempt += 1) {
      shuffled = shuffle(withIds, rng);
    }
    tiles = shuffled;
  }
  return {
    version: 1,
    type: "spelling",
    tag: target.tag,
    prompt: { instruction: "Spell the word for this meaning", text: target.meaning },
    ...(tiles ? { tiles } : {}),
    answer: { kind: "text", text: spelling },
    feedback: feedbackFor(target, spelling),
  };
}

function buildSentenceCompletion(target: PracticeWord, pool: PracticeWord[], rng: Rng): QuestionSnapshot | null {
  const occurrence = findExactOccurrence(target.inASentence, target.word);
  if (!occurrence) return null;
  const distractors = wordChoiceDistractors(target, pool, rng);
  if (!distractors) return null;
  const { choices, choiceId } = assembleChoices(
    { label: target.word },
    distractors.map((w) => ({ label: w.word })),
    rng,
  );
  return {
    version: 1,
    type: "sentence_completion",
    tag: target.tag,
    prompt: {
      instruction: "Complete the sentence",
      before: occurrence.before,
      after: occurrence.after,
    },
    choices,
    answer: { kind: "choice", choiceId },
    feedback: feedbackFor(target, target.word, target.inASentence),
  };
}

function buildRelationChoice(
  kind: "synonym" | "antonym",
  target: PracticeWord,
  pool: PracticeWord[],
  rng: Rng,
): QuestionSnapshot | null {
  const relations = kind === "synonym" ? target.synonyms : target.antonyms;
  const usable = relations.map((r) => r.trim()).filter(Boolean);
  if (!usable.length) return null;
  const answer = usable[Math.floor(rng() * usable.length)];
  const excluded = new Set(
    [target.word, ...target.synonyms, ...target.antonyms].map(normalizeText),
  );
  const candidates = new Map<string, string>();
  for (const word of pool) {
    if (word.id === target.id) continue;
    for (const value of [word.word, ...word.synonyms, ...word.antonyms]) {
      const key = normalizeText(value);
      if (key && !excluded.has(key) && !candidates.has(key)) candidates.set(key, value.trim());
    }
  }
  const distractors = shuffle([...candidates.values()], rng).slice(0, CHOICE_COUNT - 1);
  if (distractors.length < CHOICE_COUNT - 1) return null;
  const { choices, choiceId } = assembleChoices(
    { label: answer },
    distractors.map((label) => ({ label })),
    rng,
  );
  return {
    version: 1,
    type: kind === "synonym" ? "synonym_choice" : "antonym_choice",
    tag: target.tag,
    prompt: {
      instruction: kind === "synonym" ? "Pick a synonym" : "Pick an antonym",
      text: target.word,
    },
    choices,
    answer: { kind: "choice", choiceId },
    feedback: feedbackFor(target, answer),
  };
}

function hasUsableImage(word: PracticeWord) {
  return isHttpsUrl(word.imageUrl) && Boolean(word.imageCaption?.trim());
}

function buildPictureChoice(target: PracticeWord, pool: PracticeWord[], rng: Rng): QuestionSnapshot | null {
  if (!hasUsableImage(target)) return null;
  const targetWordKey = normalizeText(target.word);
  const distractors = pickDistractors(
    target,
    pool,
    rng,
    new Set([target.imageUrl!]),
    (w) => w.imageUrl ?? "",
    (w) => hasUsableImage(w) && normalizeText(w.word) !== targetWordKey,
  );
  if (!distractors) return null;
  const toChoice = (w: PracticeWord) => ({
    label: "",
    imageUrl: w.imageUrl!,
    alt: w.imageCaption!.trim(),
  });
  const { choices, choiceId } = assembleChoices(toChoice(target), distractors.map(toChoice), rng);
  return {
    version: 1,
    type: "picture_choice",
    tag: target.tag,
    prompt: { instruction: "Choose the matching picture", text: target.word },
    choices: choices.map((choice, index) => ({ ...choice, label: `Picture ${index + 1}` })),
    answer: { kind: "choice", choiceId },
    feedback: feedbackFor(target, target.imageCaption!.trim()),
  };
}

export function buildQuestion(
  type: ExerciseType,
  target: PracticeWord,
  pool: PracticeWord[],
  rng: Rng,
): QuestionSnapshot | null {
  switch (type) {
    case "meaning_choice":
      return buildMeaningChoice(target, pool, rng);
    case "word_choice":
      return buildWordChoice(target, pool, rng);
    case "spelling":
      return buildSpelling(target, rng);
    case "sentence_completion":
      return buildSentenceCompletion(target, pool, rng);
    case "synonym_choice":
      return buildRelationChoice("synonym", target, pool, rng);
    case "antonym_choice":
      return buildRelationChoice("antonym", target, pool, rng);
    case "picture_choice":
      return buildPictureChoice(target, pool, rng);
  }
}

/**
 * Builds up to `max` questions, one per target, balancing exercise types by
 * preferring the least-used eligible mode for each target.
 */
export function buildPracticeQuestions(
  targets: PracticeWord[],
  pool: PracticeWord[],
  rng: Rng,
  max = PRACTICE_MAX_QUESTIONS,
): QuestionDraft[] {
  const usage = new Map<ExerciseType, number>(EXERCISE_TYPES.map((type) => [type, 0]));
  const drafts: QuestionDraft[] = [];
  for (const target of targets) {
    if (drafts.length >= max) break;
    const order = shuffle(EXERCISE_TYPES, rng).sort(
      (a, b) => (usage.get(a) ?? 0) - (usage.get(b) ?? 0),
    );
    for (const type of order) {
      const snapshot = buildQuestion(type, target, pool, rng);
      if (!snapshot) continue;
      usage.set(type, (usage.get(type) ?? 0) + 1);
      drafts.push({ wordId: target.id, snapshot });
      break;
    }
  }
  return drafts;
}

/** Replacement for a question that can no longer be shown (e.g. an image failed to load). */
export function buildReplacementQuestion(
  target: PracticeWord,
  pool: PracticeWord[],
  rng: Rng,
  exclude: ExerciseType[],
): QuestionSnapshot {
  for (const type of shuffle(EXERCISE_TYPES.filter((t) => !exclude.includes(t)), rng)) {
    const snapshot = buildQuestion(type, target, pool, rng);
    if (snapshot) return snapshot;
  }
  // Text spelling is always answerable from the word itself.
  return buildSpelling(target, rng, true)!;
}

/** Orders target words: optional due-first, otherwise random. */
export function orderTargets(
  words: (PracticeWord & { nextReviewAt: string })[],
  dueFirst: boolean,
  now: Date,
  rng: Rng,
) {
  const shuffled = shuffle(words, rng);
  if (!dueFirst) return shuffled;
  const nowIso = now.toISOString();
  return [
    ...shuffled.filter((w) => w.nextReviewAt <= nowIso),
    ...shuffled.filter((w) => w.nextReviewAt > nowIso),
  ];
}

export type PracticeOutcome = "correct" | "incorrect" | "skipped";

export function summarizeOutcomes(outcomes: PracticeOutcome[], plannedCount: number) {
  const correct = outcomes.filter((o) => o === "correct").length;
  const incorrect = outcomes.filter((o) => o === "incorrect").length;
  const skipped = outcomes.filter((o) => o === "skipped").length;
  const graded = correct + incorrect;
  return {
    planned: plannedCount,
    answered: outcomes.length,
    unanswered: Math.max(0, plannedCount - outcomes.length),
    correct,
    incorrect,
    skipped,
    accuracy: graded ? Math.round((correct / graded) * 100) : null,
  };
}
