import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.TURSO_DATABASE_URL = `file:${process.env.TMPDIR ?? "/tmp"}/fern-daily-${process.pid}-${Date.now()}.db`;
  delete process.env.TURSO_AUTH_TOKEN;
});

vi.mock("@/lib/auth", () => ({
  isOwnerSignedIn: vi.fn().mockResolvedValue(true),
  sameOriginRequest: vi.fn().mockReturnValue(true),
}));

import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { POST as postDaily } from "@/app/api/daily-practice/route";
import { client, db, enableForeignKeys } from "@/db/client";
import { dailyPracticeQuestions, words } from "@/db/schema";
import { isOwnerSignedIn, sameOriginRequest } from "@/lib/auth";
import { answerDailyPractice, getDailyPractice, updateDailyPractice } from "@/lib/daily-practice";
import { getPracticeStats } from "@/lib/practice";
import { questionSnapshotSchema } from "@/lib/practice-engine";
import { createWord } from "@/lib/words";

const start = new Date("2026-12-20T04:30:00.000Z");
const at = (ms: number) => new Date(start.getTime() + ms);

async function addWord(word: string, createdAt = start.toISOString()) {
  const id = await createWord({
    word, meaning: `Meaning of ${word}`, example: `${word} example`,
    in_a_sentence: `This is ${word}.`, synonyms: [], antonyms: [],
  });
  if (!id) throw new Error("Could not create word.");
  await db.update(words).set({ createdAt }).where(eq(words.id, id));
  return id;
}

async function answer(questionId: string, correct: boolean, now: Date) {
  const [question] = await db.select().from(dailyPracticeQuestions).where(eq(dailyPracticeQuestions.id, questionId));
  const snap = questionSnapshotSchema.parse(question.snapshot);
  const submitted = snap.answer.kind === "text"
    ? { text: correct ? snap.answer.text : "wrong answer" }
    : { choiceId: correct ? snap.answer.choiceId : (snap.answer.choiceId === "a" ? "b" as const : "a" as const) };
  return answerDailyPractice(questionId, { answer: submitted }, now);
}

describe("daily practice", () => {
  beforeAll(async () => {
    await enableForeignKeys();
    await migrate(db, { migrationsFolder: "./drizzle" });
  });
  beforeEach(async () => {
    await client.execute("DELETE FROM daily_practice_sessions");
    await client.execute("DELETE FROM words");
    vi.mocked(isOwnerSignedIn).mockResolvedValue(true);
    vi.mocked(sameOriginRequest).mockReturnValue(true);
  });
  afterAll(async () => {
    client.close();
    const { rmSync } = await import("node:fs");
    rmSync(process.env.TURSO_DATABASE_URL!.slice("file:".length), { force: true });
  });

  it("does not consume a day when there are no words", async () => {
    await expect(updateDailyPractice("start", start)).rejects.toThrow("Add a word");
    expect(await getDailyPractice(start)).toBeNull();
  });

  it("requires owner authentication and same-origin mutations", async () => {
    const request = () => new Request("http://localhost/api/daily-practice", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start" }),
    });
    vi.mocked(sameOriginRequest).mockReturnValue(false);
    expect((await postDaily(request())).status).toBe(403);
    vi.mocked(sameOriginRequest).mockReturnValue(true);
    vi.mocked(isOwnerSignedIn).mockResolvedValue(false);
    expect((await postDaily(request())).status).toBe(401);
  });

  it("tracks active time, pauses, resumes, and stops at five minutes", async () => {
    await addWord("alpha");
    const first = await updateDailyPractice("start", start);
    expect(first.elapsedMs).toBe(0);
    expect(JSON.stringify(first.current)).not.toContain('"answer"');
    expect((await updateDailyPractice("pause", at(5_000))).elapsedMs).toBe(5_000);
    expect((await getDailyPractice(at(60_000)))?.elapsedMs).toBe(5_000);
    expect((await updateDailyPractice("start", at(60_000))).elapsedMs).toBe(5_000);
    for (let i = 1; i <= 30; i += 1) {
      await updateDailyPractice("ping", at(60_000 + i * 10_000));
    }
    const finished = await getDailyPractice(at(360_000));
    expect(finished).toMatchObject({ elapsedMs: 300_000, completed: true, current: null });
    await expect(answerDailyPractice(first.current!.id, { skip: true }, at(360_000)))
      .rejects.toThrow("five minutes are complete");
    expect((await updateDailyPractice("start", at(361_000))).completed).toBe(true);
    expect(await getDailyPractice(at(24 * 60 * 60 * 1000))).toBeNull();
  });

  it("limits abandoned connections to the activity lease", async () => {
    await addWord("alpha");
    await updateDailyPractice("start", start);
    expect((await updateDailyPractice("pause", at(60_000))).elapsedMs).toBe(10_000);
  });

  it("repeats missed words and accepts identical retries without adding a question", async () => {
    await addWord("alpha");
    const initial = await updateDailyPractice("start", start);
    const id = initial.current!.id;
    const [question] = await db.select().from(dailyPracticeQuestions).where(eq(dailyPracticeQuestions.id, id));
    const snap = questionSnapshotSchema.parse(question.snapshot);
    const wrong = snap.answer.kind === "text"
      ? { text: "wrong answer" }
      : { choiceId: snap.answer.choiceId === "a" ? "b" as const : "a" as const };
    const first = await answerDailyPractice(id, { answer: wrong }, at(1_000));
    expect(first.result.outcome).toBe("incorrect");
    expect(first.current?.id).not.toBe(id);
    const second = await answerDailyPractice(id, { answer: wrong }, at(2_000));
    expect(second.current?.id).toBe(first.current?.id);
    expect(await getPracticeStats(at(2_000))).toMatchObject({ answered: 1, incorrect: 1, today: { answered: 1 } });
    const saved = await db.select().from(dailyPracticeQuestions);
    expect(saved).toHaveLength(2);
    expect(saved[0].wordId).toBe(saved[1].wordId);
  });

  it("favors recent words while mixing older words and revisiting misses", async () => {
    const recent = await Promise.all(["alpha", "bravo", "charlie", "delta", "echo", "foxtrot"].map((word) => addWord(word)));
    const old = await Promise.all(["golf", "hotel"].map((word) => addWord(word, "2020-01-01T00:00:00.000Z")));
    let view = await updateDailyPractice("start", start);
    const seen: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      const [current] = await db.select().from(dailyPracticeQuestions).where(eq(dailyPracticeQuestions.id, view.current!.id));
      seen.push(current.wordId!);
      view = await answer(view.current!.id, i !== 0, at((i + 1) * 1000));
    }
    expect(seen.slice(0, 3).every((id) => recent.includes(id))).toBe(true);
    expect(old).toContain(seen[3]);
    let repeated = false;
    for (let i = 4; i < 12; i += 1) {
      const [current] = await db.select().from(dailyPracticeQuestions).where(eq(dailyPracticeQuestions.id, view.current!.id));
      if (current.wordId === seen[0]) { repeated = true; break; }
      view = await answer(view.current!.id, true, at((i + 1) * 1000));
    }
    expect(repeated).toBe(true);
  });

  it("prioritizes a previously missed word in a later session", async () => {
    const missed = await addWord("alpha");
    for (const word of ["bravo", "charlie", "delta", "echo", "foxtrot"]) await addWord(word);
    let view = await updateDailyPractice("start", start);
    for (let i = 0; i < 10; i += 1) {
      const [current] = await db.select().from(dailyPracticeQuestions).where(eq(dailyPracticeQuestions.id, view.current!.id));
      view = await answer(view.current!.id, current.wordId !== missed, at((i + 1) * 1000));
      if (current.wordId === missed) break;
    }
    await updateDailyPractice("pause", at(11_000));
    const nextDay = at(24 * 60 * 60 * 1000);
    view = await updateDailyPractice("start", nextDay);
    let found = false;
    for (let i = 0; i < 7; i += 1) {
      const [current] = await db.select().from(dailyPracticeQuestions).where(eq(dailyPracticeQuestions.id, view.current!.id));
      if (current.wordId === missed) { found = true; break; }
      view = await answer(view.current!.id, true, new Date(nextDay.getTime() + (i + 1) * 1000));
    }
    expect(found).toBe(true);
  });
});
