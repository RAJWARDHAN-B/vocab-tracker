import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { client, db, enableForeignKeys } from "@/db/client";
import { reviews, words } from "@/db/schema";
import { localDateKey, REVIEW_TIME_ZONE, reviewStreak } from "@/lib/time";

export async function recordReview(
  wordId: string,
  outcome: "again" | "got_it",
  expectedNextReviewAt?: string,
) {
  await enableForeignKeys();
  const reviewedAt = new Date().toISOString();
  const reviewId = randomUUID();
  const interval = `CASE WHEN ? = 'again' THEN 1
    WHEN review_interval_days < 3 THEN 3
    WHEN review_interval_days < 7 THEN 7
    WHEN review_interval_days < 14 THEN 14 ELSE 30 END`;
  const save = () => client.batch([
    {
      sql: `INSERT INTO reviews (id, word_id, outcome, reviewed_at)
        SELECT ?, id, ?, ? FROM words
        WHERE id = ? AND next_review_at <= ?
          AND (? IS NULL OR next_review_at = ?)`,
      args: [reviewId, outcome, reviewedAt, wordId, reviewedAt, expectedNextReviewAt ?? null, expectedNextReviewAt ?? null],
    },
    {
      sql: `UPDATE words SET review_interval_days = ${interval},
        next_review_at = strftime('%Y-%m-%dT%H:%M:%fZ', ?, printf('+%d days', ${interval})),
        updated_at = ?
        WHERE id = ? AND EXISTS (SELECT 1 FROM reviews WHERE id = ?)`,
      args: [outcome, reviewedAt, outcome, reviewedAt, wordId, reviewId],
    },
  ], "write");

  for (let attempt = 0; ; attempt += 1) {
    try {
      const [inserted] = await save();
      if (inserted.rowsAffected) return "saved" as const;
      const [word] = await db.select({ id: words.id }).from(words).where(eq(words.id, wordId)).limit(1);
      return word ? "stale" as const : "missing" as const;
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "SQLITE_BUSY") || attempt >= 4) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 25 * 2 ** attempt));
    }
  }
}

export async function getReviewProgress(now = new Date()) {
  await enableForeignKeys();
  const events = await db
    .select({ reviewedAt: reviews.reviewedAt })
    .from(reviews);
  const dates = events.map(({ reviewedAt }) =>
    localDateKey(new Date(reviewedAt), REVIEW_TIME_ZONE),
  );
  const today = localDateKey(now, REVIEW_TIME_ZONE);
  return {
    reviewedToday: dates.filter((date) => date === today).length,
    streak: reviewStreak(dates, today),
  };
}
