import { randomInt, randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { db, enableForeignKeys } from "@/db/client";
import { dailyPracticeQuestions, dailyPracticeSessions, practiceAttempts, practiceQuestions, words } from "@/db/schema";
import {
  buildPracticeQuestions,
  gradeAnswer,
  questionSnapshotSchema,
  seededRng,
  shuffle,
  toPublicQuestion,
  type SubmittedAnswer,
} from "@/lib/practice-engine";
import { PracticeError } from "@/lib/practice";
import { localDateKey, REVIEW_TIME_ZONE, STUDY_GOAL_MS } from "@/lib/time";

const LEASE_MS = 10_000;
const RECENT_MS = 30 * 24 * 60 * 60 * 1000;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Session = typeof dailyPracticeSessions.$inferSelect;
type Question = typeof dailyPracticeQuestions.$inferSelect;
type Submission = { skip: true } | { skip?: false; answer: SubmittedAnswer };

function snapshot(question: Question) {
  const parsed = questionSnapshotSchema.safeParse(question.snapshot);
  if (!parsed.success) throw new Error(`Daily question ${question.id} has an invalid snapshot.`);
  return parsed.data;
}

function elapsed(session: Session, now: Date) {
  const since = session.activeAt ? new Date(session.activeAt).getTime() : now.getTime();
  return Math.min(STUDY_GOAL_MS, session.elapsedMs + Math.max(0, Math.min(LEASE_MS, now.getTime() - since)));
}

async function sync(tx: Tx, session: Session, now: Date, active: boolean) {
  const elapsedMs = elapsed(session, now);
  const completedAt = session.completedAt ?? (elapsedMs >= STUDY_GOAL_MS ? now.toISOString() : null);
  const [updated] = await tx.update(dailyPracticeSessions).set({
    elapsedMs,
    activeAt: active && !completedAt ? now.toISOString() : null,
    completedAt,
  }).where(eq(dailyPracticeSessions.id, session.id)).returning();
  return updated;
}

async function questionsFor(tx: Tx, sessionId: string) {
  return tx.select().from(dailyPracticeQuestions)
    .where(eq(dailyPracticeQuestions.sessionId, sessionId)).orderBy(asc(dailyPracticeQuestions.position));
}

async function addQuestion(tx: Tx, session: Session, questions: Question[], now: Date) {
  const pool = await tx.select().from(words);
  if (!pool.length) throw new PracticeError(400, "Add a word before starting daily practice.");
  const regularHistory = await tx.select({
    wordId: practiceQuestions.wordId,
    outcome: practiceAttempts.outcome,
    answeredAt: practiceAttempts.answeredAt,
  }).from(practiceAttempts).innerJoin(practiceQuestions, eq(practiceAttempts.questionId, practiceQuestions.id));
  const dailyHistory = await tx.select({
    wordId: dailyPracticeQuestions.wordId,
    outcome: dailyPracticeQuestions.outcome,
    answeredAt: dailyPracticeQuestions.answeredAt,
  }).from(dailyPracticeQuestions);
  const history = [...regularHistory, ...dailyHistory]
    .filter((entry) => entry.wordId && entry.outcome && entry.outcome !== "skipped" && entry.answeredAt)
    .sort((a, b) => (b.answeredAt ?? "").localeCompare(a.answeredAt ?? ""));
  const latest = new Map<string, string>();
  for (const entry of history) {
    if (entry.wordId && entry.outcome && !latest.has(entry.wordId)) latest.set(entry.wordId, entry.outcome);
  }
  const recentlySeen = new Set(questions.slice(-3).map((question) => question.wordId));
  const eligible = pool.filter((word) => !recentlySeen.has(word.id));
  const candidates = eligible.length ? eligible : pool.filter((word) => word.id !== questions.at(-1)?.wordId);
  const available = candidates.length ? candidates : pool;
  const rng = seededRng(randomInt(2 ** 31));
  const missed = available.filter((word) => latest.get(word.id) === "incorrect");
  const recent = available.filter((word) => now.getTime() - new Date(word.createdAt).getTime() <= RECENT_MS);
  const older = available.filter((word) => !recent.includes(word));
  const preferred = missed.length && questions.length % 3 === 2
    ? missed
    : questions.length % 4 === 3 && older.length
      ? older
      : recent.length ? recent : available;
  const targets = [...shuffle(preferred, rng), ...shuffle(available.filter((word) => !preferred.includes(word)), rng)];
  const [draft] = buildPracticeQuestions(targets, pool, rng, 1);
  if (!draft) throw new PracticeError(400, "No practice questions could be built from your words.");
  const [created] = await tx.insert(dailyPracticeQuestions).values({
    id: randomUUID(), sessionId: session.id, position: questions.length,
    wordId: draft.wordId, snapshot: draft.snapshot,
  }).returning();
  return created;
}

function publicView(session: Session, questions: Question[], now: Date) {
  const current = questions.find((question) => !question.outcome);
  const spent = elapsed(session, now);
  return {
    sessionId: session.id,
    elapsedMs: spent,
    goalMs: STUDY_GOAL_MS,
    active: Boolean(session.activeAt) && spent < STUDY_GOAL_MS,
    completed: Boolean(session.completedAt) || spent >= STUDY_GOAL_MS,
    current: current && spent < STUDY_GOAL_MS ? toPublicQuestion(current.id, current.position, snapshot(current)) : null,
    answered: questions.filter((question) => question.outcome).length,
  };
}

export async function getDailyPractice(now = new Date()) {
  await enableForeignKeys();
  const [session] = await db.select().from(dailyPracticeSessions)
    .where(eq(dailyPracticeSessions.localDay, localDateKey(now, REVIEW_TIME_ZONE))).limit(1);
  if (!session) return null;
  const questions = await db.select().from(dailyPracticeQuestions)
    .where(eq(dailyPracticeQuestions.sessionId, session.id)).orderBy(asc(dailyPracticeQuestions.position));
  return publicView(session, questions, now);
}

export async function updateDailyPractice(action: "start" | "ping" | "pause", now = new Date()) {
  await enableForeignKeys();
  return db.transaction(async (tx) => {
    const localDay = localDateKey(now, REVIEW_TIME_ZONE);
    let [session] = await tx.select().from(dailyPracticeSessions)
      .where(eq(dailyPracticeSessions.localDay, localDay)).limit(1);
    if (!session) {
      if (action !== "start") throw new PracticeError(409, "Start today's practice first.");
      const [created] = await tx.insert(dailyPracticeSessions).values({
        id: randomUUID(), localDay, startedAt: now.toISOString(), activeAt: now.toISOString(),
      }).returning();
      session = created;
    } else {
      session = await sync(tx, session, now, action !== "pause");
    }
    const questions = await questionsFor(tx, session.id);
    if (!session.completedAt && !questions.length) questions.push(await addQuestion(tx, session, questions, now));
    return publicView(session, questions, now);
  });
}

export async function answerDailyPractice(questionId: string, submission: Submission, now = new Date()) {
  await enableForeignKeys();
  return db.transaction(async (tx) => {
    const [existingSession] = await tx.select().from(dailyPracticeSessions)
      .where(eq(dailyPracticeSessions.localDay, localDateKey(now, REVIEW_TIME_ZONE))).limit(1);
    if (!existingSession) throw new PracticeError(409, "Start today's practice first.");
    const session = await sync(tx, existingSession, now, Boolean(existingSession.activeAt));
    const questions = await questionsFor(tx, session.id);
    const question = questions.find((item) => item.id === questionId);
    if (!question) throw new PracticeError(404, "Question not found.");
    const submittedAnswer = JSON.stringify(submission);
    if (question.outcome && question.submittedAnswer !== submittedAnswer) {
      throw new PracticeError(409, "This question was already answered differently.");
    }
    if (!question.outcome) {
      if (session.completedAt) throw new PracticeError(409, "Today's five minutes are complete.");
      if (!session.activeAt) throw new PracticeError(409, "Resume practice before answering.");
      if (questions.find((item) => !item.outcome)?.id !== questionId) throw new PracticeError(409, "Answer the current question first.");
      const outcome = submission.skip ? "skipped" : gradeAnswer(snapshot(question), submission.answer);
      if (!outcome) throw new PracticeError(400, "That answer does not fit this question.");
      const [updated] = await tx.update(dailyPracticeQuestions).set({
        outcome, submittedAnswer, answeredAt: now.toISOString(),
      }).where(and(eq(dailyPracticeQuestions.id, question.id), eq(dailyPracticeQuestions.sessionId, session.id))).returning();
      questions[question.position] = updated;
      questions.push(await addQuestion(tx, session, questions, now));
    }
    const answered = questions.find((item) => item.id === questionId)!;
    const details = snapshot(answered);
    return {
      ...publicView(session, questions, now),
      result: {
        outcome: answered.outcome,
        expected: details.feedback.expected,
        correctChoiceId: details.answer.kind === "choice" ? details.answer.choiceId : null,
        feedback: details.feedback,
      },
    };
  });
}

export type DailyPracticeView = NonNullable<Awaited<ReturnType<typeof getDailyPractice>>>;
export type DailyPracticeResult = Awaited<ReturnType<typeof answerDailyPractice>>["result"];
