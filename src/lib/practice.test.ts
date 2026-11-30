import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  // Transactions open a new libSQL connection, so an in-memory database would be lost.
  process.env.TURSO_DATABASE_URL = `file:${process.env.TMPDIR ?? "/tmp"}/fern-practice-${process.pid}-${Date.now()}.db`;
  delete process.env.TURSO_AUTH_TOKEN;
});

vi.mock("@/lib/auth", () => ({
  isOwnerSignedIn: vi.fn().mockResolvedValue(true),
  sameOriginRequest: vi.fn().mockReturnValue(true),
}));

import { migrate } from "drizzle-orm/libsql/migrator";
import { client, db, enableForeignKeys } from "@/db/client";
import { POST as postAnswer } from "@/app/api/practice/sessions/[id]/answers/route";
import { POST as postFinish } from "@/app/api/practice/sessions/[id]/finish/route";
import { POST as postReplace } from "@/app/api/practice/sessions/[id]/questions/[questionId]/replace/route";
import { GET as getSession } from "@/app/api/practice/sessions/[id]/route";
import { POST as postSession } from "@/app/api/practice/sessions/route";
import { isOwnerSignedIn, sameOriginRequest } from "@/lib/auth";
import {
  buildPracticeQuestions,
  buildQuestion,
  findExactOccurrence,
  gradeAnswer,
  graphemes,
  type PracticeWord,
  seededRng,
  summarizeOutcomes,
} from "@/lib/practice-engine";
import { createWord } from "@/lib/words";

function word(overrides: Partial<PracticeWord> & { word: string }): PracticeWord {
  return {
    id: overrides.word,
    tag: null,
    meaning: `Meaning of ${overrides.word}.`,
    synonyms: [],
    antonyms: [],
    inASentence: `A sentence without the target.`,
    imageUrl: null,
    imageCaption: null,
    ...overrides,
  };
}

describe("practice engine", () => {
  const pool = ["alpha", "bravo", "charlie", "delta", "echo"].map((w) => word({ word: w }));

  it("builds meaning choices with four distinct meanings and a single answer", () => {
    const snapshot = buildQuestion("meaning_choice", pool[0], pool, seededRng(1))!;
    const labels = snapshot.choices!.map((c) => c.label);
    expect(new Set(labels).size).toBe(4);
    expect(snapshot.answer.kind).toBe("choice");
    const correct = snapshot.choices!.find(
      (c) => snapshot.answer.kind === "choice" && c.id === snapshot.answer.choiceId,
    );
    expect(correct?.label).toBe(pool[0].meaning);
  });

  it("refuses meaning choice when distinct meanings are unavailable", () => {
    const same = pool.map((w) => ({ ...w, meaning: "Same thing." }));
    expect(buildQuestion("meaning_choice", same[0], same, seededRng(1))).toBeNull();
  });

  it("excludes word-choice distractors sharing the prompt's meaning", () => {
    const twins = [...pool, word({ word: "foxtrot", meaning: "meaning of ALPHA" })];
    for (let seed = 0; seed < 20; seed += 1) {
      const snapshot = buildQuestion("word_choice", twins[0], twins, seededRng(seed))!;
      expect(snapshot.choices!.map((c) => c.label)).not.toContain("foxtrot");
    }
  });

  it("blanks exactly one whole-word sentence occurrence and skips ambiguous ones", () => {
    expect(findExactOccurrence("The Ephemeral glow faded.", "ephemeral")).toEqual({
      before: "The ",
      match: "Ephemeral",
      after: " glow faded.",
    });
    expect(findExactOccurrence("Run, run away.", "run")).toBeNull();
    expect(findExactOccurrence("She was running.", "run")).toBeNull();
    const target = word({ word: "alpha", inASentence: "Alphabet soup." });
    expect(buildQuestion("sentence_completion", target, pool, seededRng(1))).toBeNull();
  });

  it("uses grapheme tiles with unique ids for repeated letters", () => {
    expect(graphemes("e\u0301te\u0301")).toHaveLength(3);
    const snapshot = buildQuestion("spelling", word({ word: "llama" }), pool, seededRng(3))!;
    expect(snapshot.tiles).toHaveLength(5);
    expect(new Set(snapshot.tiles!.map((t) => t.id)).size).toBe(5);
    expect(gradeAnswer(snapshot, { text: "  LLAMA " })).toBe("correct");
    expect(gradeAnswer(snapshot, { text: "lama" })).toBe("incorrect");
    expect(gradeAnswer(snapshot, { choiceId: "a" })).toBeNull();
    const phrase = buildQuestion("spelling", word({ word: "break the ice" }), pool, seededRng(3))!;
    expect(phrase.tiles).toBeUndefined();
  });

  it("never offers the target's own relations as relation distractors", () => {
    const target = word({ word: "happy", synonyms: ["glad", "cheerful"], antonyms: ["sad"] });
    const others = [
      word({ word: "glad" }),
      word({ word: "sad" }),
      word({ word: "table" }),
      word({ word: "river", synonyms: ["stream"] }),
      word({ word: "stone" }),
    ];
    for (let seed = 0; seed < 20; seed += 1) {
      const snapshot = buildQuestion("synonym_choice", target, [target, ...others], seededRng(seed))!;
      const labels = snapshot.choices!.map((c) => c.label.toLowerCase());
      expect(labels.filter((l) => ["glad", "cheerful", "sad", "happy"].includes(l))).toHaveLength(1);
    }
    expect(buildQuestion("antonym_choice", word({ word: "x" }), others, seededRng(1))).toBeNull();
  });

  it("requires four captioned HTTPS images for picture choice", () => {
    const withImages = pool.map((w, i) => ({
      ...w,
      imageUrl: `https://img.example/${i}.png`,
      imageCaption: `Caption ${i}`,
    }));
    expect(buildQuestion("picture_choice", withImages[0], withImages, seededRng(1))?.choices).toHaveLength(4);
    const uncaptioned = withImages.map((w, i) => (i > 1 ? { ...w, imageCaption: null } : w));
    expect(buildQuestion("picture_choice", uncaptioned[0], uncaptioned, seededRng(1))).toBeNull();
  });

  it("is deterministic for a seed and uses each target once", () => {
    const a = buildPracticeQuestions(pool, pool, seededRng(42));
    const b = buildPracticeQuestions(pool, pool, seededRng(42));
    expect(a).toEqual(b);
    expect(new Set(a.map((d) => d.wordId)).size).toBe(pool.length);
  });

  it("omits accuracy when nothing was graded", () => {
    expect(summarizeOutcomes(["skipped"], 3)).toMatchObject({ accuracy: null, unanswered: 2 });
    expect(summarizeOutcomes(["correct", "incorrect", "skipped"], 3).accuracy).toBe(50);
  });
});

const BASE = "http://localhost:3000";

function jsonRequest(path: string, body?: unknown) {
  return new Request(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", origin: BASE, host: "localhost:3000" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function ctx<T extends Record<string, string>>(params: T) {
  return { params: Promise.resolve(params) };
}

type View = {
  session: { id: string; status: string; plannedCount: number; answeredCount: number };
  current: { id: string; inputMode: "choice" | "text"; choices?: { id: string }[]; type: string } | null;
  summary: { correct: number; incorrect: number; skipped: number };
  result?: { outcome: string; correctChoiceId: string | null; expected: string };
};

async function startSession(body: unknown = {}) {
  const response = await postSession(jsonRequest("/api/practice/sessions", body));
  return { status: response.status, json: (await response.json()) as View & Record<string, unknown> };
}

describe("practice routes", () => {
  beforeAll(async () => {
    await enableForeignKeys();
    await migrate(db, { migrationsFolder: "./drizzle" });
    for (const w of ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot"]) {
      await createWord({
        word: w,
        tag: w === "alpha" ? "noun" : null,
        meaning: `The ${w} meaning.`,
        synonyms: [],
        antonyms: [],
        example: `${w} example.`,
        in_a_sentence: `I said ${w} today.`,
      });
    }
  });

  afterAll(async () => {
    client.close();
    const { rmSync } = await import("node:fs");
    rmSync(process.env.TURSO_DATABASE_URL!.slice("file:".length), { force: true });
  });

  beforeEach(async () => {
    await client.execute("DELETE FROM practice_sessions");
    vi.mocked(isOwnerSignedIn).mockResolvedValue(true);
    vi.mocked(sameOriginRequest).mockReturnValue(true);
  });

  it("rejects cross-origin and signed-out requests", async () => {
    vi.mocked(sameOriginRequest).mockReturnValue(false);
    expect((await startSession()).status).toBe(403);
    vi.mocked(sameOriginRequest).mockReturnValue(true);
    vi.mocked(isOwnerSignedIn).mockResolvedValue(false);
    expect((await startSession()).status).toBe(401);
  });

  it("runs a full session without touching reviews or schedules", async () => {
    const before = await client.execute("SELECT next_review_at FROM words ORDER BY word");
    const { status, json } = await startSession();
    expect(status).toBe(201);
    expect(json.session.plannedCount).toBe(6);
    expect(JSON.stringify(json.current)).not.toContain("answer");

    const second = await startSession();
    expect(second.status).toBe(409);
    expect(second.json.active_session_id).toBe(json.session.id);

    let view: View = json;
    while (view.current) {
      const answer =
        view.current.inputMode === "choice" ? { choiceId: "a" } : { text: "wrong" };
      const response = await postAnswer(
        jsonRequest(`/api/practice/sessions/${view.session.id}/answers`, {
          question_id: view.current.id,
          answer,
        }),
        ctx({ id: view.session.id }),
      );
      expect(response.status).toBe(200);
      view = (await response.json()) as View;
      expect(view.result?.expected).toBeTruthy();
    }
    expect(view.session.status).toBe("completed");
    expect(view.summary.correct + view.summary.incorrect).toBe(6);

    const reviews = await client.execute("SELECT COUNT(*) AS n FROM reviews");
    expect(Number(reviews.rows[0].n)).toBe(0);
    const after = await client.execute("SELECT next_review_at FROM words ORDER BY word");
    expect(after.rows).toEqual(before.rows);
  });

  it("is retry-safe and rejects conflicting or out-of-order answers", async () => {
    const { json } = await startSession();
    const id = json.session.id;
    const first = json.current!;
    const body = first.inputMode === "choice"
      ? { question_id: first.id, answer: { choiceId: "b" } }
      : { question_id: first.id, answer: { text: "x" } };
    const one = await postAnswer(jsonRequest(`/api/practice/sessions/${id}/answers`, body), ctx({ id }));
    const two = await postAnswer(jsonRequest(`/api/practice/sessions/${id}/answers`, body), ctx({ id }));
    expect(two.status).toBe(200);
    expect(((await two.json()) as View).result).toEqual(((await one.json()) as View).result);

    const conflict = await postAnswer(
      jsonRequest(`/api/practice/sessions/${id}/answers`, { question_id: first.id, skip: true }),
      ctx({ id }),
    );
    expect(conflict.status).toBe(409);

    const view = (await (await getSession(new Request(`${BASE}/x`), ctx({ id }))).json()) as View;
    expect(view.session.answeredCount).toBe(1);
    const attempts = await client.execute("SELECT COUNT(*) AS n FROM practice_attempts");
    expect(Number(attempts.rows[0].n)).toBe(1);

    const skipped = await postAnswer(
      jsonRequest(`/api/practice/sessions/${id}/answers`, { question_id: view.current!.id, skip: true }),
      ctx({ id }),
    );
    expect(((await skipped.json()) as View).result?.outcome).toBe("skipped");
  });

  it("finishes idempotently and rejects conflicting terminal actions", async () => {
    const { json } = await startSession({ tag: "noun" });
    const id = json.session.id;
    expect(json.session.plannedCount).toBe(1);
    const finish = (action: string) =>
      postFinish(jsonRequest(`/api/practice/sessions/${id}/finish`, { action }), ctx({ id }));
    expect((await finish("abandon")).status).toBe(200);
    expect((await finish("abandon")).status).toBe(200);
    expect((await finish("complete")).status).toBe(409);
    const late = await postAnswer(
      jsonRequest(`/api/practice/sessions/${id}/answers`, { question_id: json.current!.id, skip: true }),
      ctx({ id }),
    );
    expect(late.status).toBe(409);
  });

  it("reports an empty collection scope clearly", async () => {
    const { status, json } = await startSession({ tag: "idiom" });
    expect(status).toBe(422);
    expect(json.code).toBe("no_eligible_questions");
  });

  it("replaces a picture question with a text mode after an image failure", async () => {
    const { json } = await startSession();
    const id = json.session.id;
    const questionId = json.current!.id;
    await client.execute({
      sql: "UPDATE practice_questions SET exercise_type = 'picture_choice', snapshot = json_set(snapshot, '$.type', 'picture_choice') WHERE id = ?",
      args: [questionId],
    });
    const response = await postReplace(
      jsonRequest(`/api/practice/sessions/${id}/questions/${questionId}/replace`),
      ctx({ id, questionId }),
    );
    const view = (await response.json()) as View;
    expect(view.current?.id).toBe(questionId);
    expect(view.current?.type).not.toBe("picture_choice");
    expect(view.session.answeredCount).toBe(0);
  });
});
