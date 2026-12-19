import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.TURSO_DATABASE_URL = `file:${process.env.TMPDIR ?? "/tmp"}/fern-reviews-${process.pid}-${Date.now()}.db`;
  delete process.env.TURSO_AUTH_TOKEN;
});

vi.mock("@/lib/auth", () => ({
  isOwnerSignedIn: vi.fn().mockResolvedValue(true),
  sameOriginRequest: vi.fn().mockReturnValue(true),
}));

import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { POST } from "@/app/api/reviews/route";
import { client, db } from "@/db/client";
import { words } from "@/db/schema";
import { isOwnerSignedIn, sameOriginRequest } from "@/lib/auth";
import { getReviewProgress } from "@/lib/reviews";
import { countDueWords, createWord, getWord, listDueWords } from "@/lib/words";

async function addWord(word: string) {
  const id = await createWord({
    word,
    meaning: `Meaning of ${word}.`,
    example: `Example of ${word}.`,
    in_a_sentence: `A sentence with ${word}.`,
    synonyms: [],
    antonyms: [],
  });
  if (!id) throw new Error("Could not create test word.");
  return id;
}

function reviewRequest(id: string, nextReviewAt?: string, outcome = "got_it") {
  return new Request("http://localhost/api/reviews", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ word_id: id, outcome, next_review_at: nextReviewAt }),
  });
}

describe("review scheduling", () => {
  beforeAll(async () => {
    await migrate(db, { migrationsFolder: "./drizzle" });
  });

  beforeEach(async () => {
    await client.execute("DELETE FROM reviews");
    await client.execute("DELETE FROM words");
    vi.mocked(isOwnerSignedIn).mockResolvedValue(true);
    vi.mocked(sameOriginRequest).mockReturnValue(true);
  });

  afterAll(async () => {
    client.close();
    const { rmSync } = await import("node:fs");
    rmSync(process.env.TURSO_DATABASE_URL!.slice("file:".length), { force: true });
  });

  it("rejects a stale second review without changing the schedule or progress", async () => {
    const id = await addWord("alpha");
    const original = await getWord(id);
    expect(original).not.toBeNull();
    expect((await POST(reviewRequest(id, original!.nextReviewAt))).status).toBe(200);
    expect((await POST(reviewRequest(id, original!.nextReviewAt))).status).toBe(409);
    expect((await POST(reviewRequest(id))).status).toBe(409);
    expect((await getWord(id))?.reviewIntervalDays).toBe(3);
    expect((await getReviewProgress()).reviewedToday).toBe(1);
  });

  it("rejects a stale card even when the rescheduled word is due again", async () => {
    const id = await addWord("alpha");
    const original = await getWord(id);
    await db.update(words).set({ nextReviewAt: "2000-01-01T00:00:00.000Z" }).where(eq(words.id, id));
    expect((await POST(reviewRequest(id, original!.nextReviewAt))).status).toBe(409);
    expect((await getReviewProgress()).reviewedToday).toBe(0);
  });

  it("only records one of two simultaneous reviews", async () => {
    const id = await addWord("alpha");
    const original = await getWord(id);
    const responses = await Promise.all([
      POST(reviewRequest(id, original!.nextReviewAt)),
      POST(reviewRequest(id, original!.nextReviewAt)),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect((await getReviewProgress()).reviewedToday).toBe(1);
    expect((await getWord(id))?.reviewIntervalDays).toBe(3);
  });

  it("preserves interval progression and resets again to one day", async () => {
    const id = await addWord("alpha");
    for (const [outcome, interval] of [
      ["got_it", 3], ["got_it", 7], ["got_it", 14],
      ["got_it", 30], ["got_it", 30], ["again", 1],
    ] as const) {
      await db.update(words).set({ nextReviewAt: "2000-01-01T00:00:00.000Z" }).where(eq(words.id, id));
      expect((await POST(reviewRequest(id, "2000-01-01T00:00:00.000Z", outcome))).status).toBe(200);
      const saved = await getWord(id);
      expect(saved?.reviewIntervalDays).toBe(interval);
      expect(new Date(saved!.nextReviewAt).getTime() - new Date(saved!.updatedAt).getTime())
        .toBe(interval * 24 * 60 * 60 * 1000);
    }
  });

  it("counts all due words while keeping review rounds capped at ten", async () => {
    for (let i = 0; i < 11; i += 1) await addWord(`word${i}`);
    expect(await countDueWords()).toBe(11);
    expect(await listDueWords()).toHaveLength(10);
  });
});
