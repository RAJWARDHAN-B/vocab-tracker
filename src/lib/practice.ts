import { randomInt, randomUUID } from "node:crypto";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { db, enableForeignKeys } from "@/db/client";
import {
  practiceAttempts,
  practiceQuestions,
  practiceSessions,
  dailyPracticeQuestions,
  words,
} from "@/db/schema";
import {
  buildPracticeQuestions,
  buildReplacementQuestion,
  orderTargets,
  type PracticeOutcome,
  type PracticeWord,
  PRACTICE_MAX_QUESTIONS,
  type PublicQuestion,
  type QuestionSnapshot,
  questionSnapshotSchema,
  seededRng,
  type SubmittedAnswer,
  gradeAnswer,
  summarizeOutcomes,
  toPublicQuestion,
} from "@/lib/practice-engine";
import { localDateKey, REVIEW_TIME_ZONE } from "@/lib/time";
import type { WordTag } from "@/lib/validation";

export type PracticeSettings = { tag: WordTag | null; dueFirst: boolean };

type SessionRow = typeof practiceSessions.$inferSelect;
type QuestionRow = typeof practiceQuestions.$inferSelect;
type AttemptRow = typeof practiceAttempts.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class PracticeError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

async function loadPracticeWords(executor: Tx | typeof db = db) {
  const rows = await executor
    .select({
      id: words.id,
      word: words.word,
      tag: words.tag,
      meaning: words.meaning,
      synonyms: words.synonyms,
      antonyms: words.antonyms,
      inASentence: words.inASentence,
      imageUrl: words.imageUrl,
      imageCaption: words.imageCaption,
      nextReviewAt: words.nextReviewAt,
    })
    .from(words);
  return rows;
}

function generate(
  allWords: Awaited<ReturnType<typeof loadPracticeWords>>,
  settings: PracticeSettings,
  seed: number,
  now: Date,
) {
  const rng = seededRng(seed);
  const scoped = settings.tag ? allWords.filter((w) => w.tag === settings.tag) : allWords;
  const targets = orderTargets(scoped, settings.dueFirst, now, rng);
  return {
    scopedCount: scoped.length,
    drafts: buildPracticeQuestions(targets, allWords, rng, PRACTICE_MAX_QUESTIONS),
  };
}

export async function previewPractice(settings: PracticeSettings, now = new Date()) {
  await enableForeignKeys();
  const allWords = await loadPracticeWords();
  const { scopedCount, drafts } = generate(allWords, settings, randomInt(2 ** 31), now);
  return { available: scopedCount, planned: drafts.length, total: allWords.length };
}

function parseSnapshot(row: QuestionRow): QuestionSnapshot {
  const parsed = questionSnapshotSchema.safeParse(row.snapshot);
  if (!parsed.success) throw new Error(`Practice question ${row.id} has an invalid snapshot.`);
  return parsed.data;
}

function isUniqueViolation(error: unknown, index: string) {
  let current: unknown = error;
  while (current instanceof Error) {
    if (current.message.includes("UNIQUE constraint failed") && current.message.includes(index)) {
      return true;
    }
    current = (current as Error & { cause?: unknown }).cause;
  }
  return false;
}

export async function getActivePracticeSession() {
  await enableForeignKeys();
  const [active] = await db
    .select()
    .from(practiceSessions)
    .where(eq(practiceSessions.status, "active"))
    .limit(1);
  if (!active) return null;
  const [{ answered }] = await db
    .select({ answered: count() })
    .from(practiceAttempts)
    .innerJoin(practiceQuestions, eq(practiceAttempts.questionId, practiceQuestions.id))
    .where(eq(practiceQuestions.sessionId, active.id));
  return { ...publicSession(active), answeredCount: Number(answered) };
}

export async function createPracticeSession(settings: PracticeSettings, now = new Date()) {
  await enableForeignKeys();
  const id = randomUUID();
  const startedAt = now.toISOString();
  try {
    return await db.transaction(async (tx) => {
      const [active] = await tx
        .select({ id: practiceSessions.id })
        .from(practiceSessions)
        .where(eq(practiceSessions.status, "active"))
        .limit(1);
      if (active) {
        throw new PracticeError(409, "Another practice session is already active.", {
          active_session_id: active.id,
        });
      }
      const { drafts } = generate(await loadPracticeWords(tx), settings, randomInt(2 ** 31), now);
      if (!drafts.length) return { kind: "empty" as const };

      await tx.insert(practiceSessions).values({
        id,
        status: "active",
        settings,
        plannedCount: drafts.length,
        startedAt,
        endedAt: null,
      });
      await tx.insert(practiceQuestions).values(
        drafts.map((draft, position) => ({
          id: randomUUID(),
          sessionId: id,
          position,
          exerciseType: draft.snapshot.type,
          wordId: draft.wordId,
          snapshot: draft.snapshot,
        })),
      );
      return { kind: "created" as const, id, plannedCount: drafts.length };
    });
  } catch (error) {
    if (isUniqueViolation(error, "practice_sessions")) {
      const active = await getActivePracticeSession();
      throw new PracticeError(409, "Another practice session is already active.", {
        active_session_id: active?.id ?? null,
      });
    }
    throw error;
  }
}

function publicSession(session: SessionRow) {
  return {
    id: session.id,
    status: session.status,
    settings: session.settings,
    plannedCount: session.plannedCount,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
  };
}

async function loadSession(executor: Tx | typeof db, sessionId: string) {
  const [session] = await executor
    .select()
    .from(practiceSessions)
    .where(eq(practiceSessions.id, sessionId))
    .limit(1);
  if (!session) return null;
  const questions = await executor
    .select()
    .from(practiceQuestions)
    .where(eq(practiceQuestions.sessionId, sessionId))
    .orderBy(asc(practiceQuestions.position));
  const attempts = questions.length
    ? await executor
        .select()
        .from(practiceAttempts)
        .where(inArray(practiceAttempts.questionId, questions.map((q) => q.id)))
    : [];
  return { session, questions, attempts };
}

function buildView(
  session: SessionRow,
  questions: QuestionRow[],
  attempts: AttemptRow[],
) {
  const answered = new Set(attempts.map((a) => a.questionId));
  const currentRow =
    session.status === "active" ? questions.find((q) => !answered.has(q.id)) ?? null : null;
  const current: PublicQuestion | null = currentRow
    ? toPublicQuestion(currentRow.id, currentRow.position, parseSnapshot(currentRow))
    : null;
  const outcomes = attempts.map((a) => a.outcome as PracticeOutcome);
  return {
    session: { ...publicSession(session), answeredCount: attempts.length },
    current,
    summary: summarizeOutcomes(outcomes, session.plannedCount),
  };
}

export type PracticeView = ReturnType<typeof buildView>;
export type PracticeAnswerResult = ReturnType<typeof describeResult>;

export async function getPracticeSessionView(sessionId: string) {
  await enableForeignKeys();
  const loaded = await loadSession(db, sessionId);
  if (!loaded) return null;
  return buildView(loaded.session, loaded.questions, loaded.attempts);
}

export type AnswerSubmission = { skip: true } | { skip?: false; answer: SubmittedAnswer };

function serializeSubmission(submission: AnswerSubmission) {
  return submission.skip ? JSON.stringify({ skip: true }) : JSON.stringify(submission.answer);
}

function describeResult(question: QuestionRow, attempt: AttemptRow) {
  const snapshot = parseSnapshot(question);
  return {
    questionId: question.id,
    outcome: attempt.outcome as PracticeOutcome,
    correctChoiceId: snapshot.answer.kind === "choice" ? snapshot.answer.choiceId : null,
    expected: snapshot.feedback.expected,
    feedback: snapshot.feedback,
  };
}

export async function submitPracticeAnswer(
  sessionId: string,
  questionId: string,
  submission: AnswerSubmission,
  now = new Date(),
) {
  await enableForeignKeys();
  const serialized = serializeSubmission(submission);
  const run = () =>
    db.transaction(async (tx) => {
      const loaded = await loadSession(tx, sessionId);
      if (!loaded) throw new PracticeError(404, "Practice session not found.");
      const { session, questions, attempts } = loaded;
      const question = questions.find((q) => q.id === questionId);
      if (!question) throw new PracticeError(404, "Question not found in this session.");

      const existing = attempts.find((a) => a.questionId === questionId);
      if (existing) {
        if (existing.submittedAnswer !== serialized) {
          throw new PracticeError(409, "This question was already answered differently.");
        }
        return { result: describeResult(question, existing), ...buildView(session, questions, attempts) };
      }
      if (session.status !== "active") {
        throw new PracticeError(409, `This practice session is ${session.status}.`);
      }
      if (question.position !== attempts.length) {
        throw new PracticeError(409, "Answer the current question first.");
      }

      let outcome: PracticeOutcome = "skipped";
      if (!submission.skip) {
        const graded = gradeAnswer(parseSnapshot(question), submission.answer);
        if (!graded) throw new PracticeError(400, "That answer type does not fit this question.");
        outcome = graded;
      }
      const attempt: AttemptRow = {
        id: randomUUID(),
        questionId,
        submittedAnswer: serialized,
        outcome,
        answeredAt: now.toISOString(),
      };
      await tx.insert(practiceAttempts).values(attempt);
      const allAttempts = [...attempts, attempt];
      let updatedSession = session;
      if (allAttempts.length >= questions.length) {
        const [completed] = await tx
          .update(practiceSessions)
          .set({ status: "completed", endedAt: now.toISOString() })
          .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.status, "active")))
          .returning();
        if (!completed) throw new PracticeError(409, "This practice session is no longer active.");
        updatedSession = completed;
      }
      return {
        result: describeResult(question, attempt),
        ...buildView(updatedSession, questions, allAttempts),
      };
    });
  try {
    return await run();
  } catch (error) {
    // A concurrent duplicate submission lost the race; replay to return the stored result.
    if (isUniqueViolation(error, "practice_attempts")) return run();
    throw error;
  }
}

export async function finishPracticeSession(
  sessionId: string,
  action: "complete" | "abandon",
  now = new Date(),
) {
  await enableForeignKeys();
  const target = action === "complete" ? "completed" : "abandoned";
  return db.transaction(async (tx) => {
    const loaded = await loadSession(tx, sessionId);
    if (!loaded) throw new PracticeError(404, "Practice session not found.");
    let { session } = loaded;
    if (session.status === "active") {
      const [updated] = await tx
        .update(practiceSessions)
        .set({ status: target, endedAt: now.toISOString() })
        .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.status, "active")))
        .returning();
      if (!updated) throw new PracticeError(409, "This practice session changed; reload and try again.");
      session = updated;
    } else if (session.status !== target) {
      throw new PracticeError(409, `This practice session is already ${session.status}.`);
    }
    return buildView(session, loaded.questions, loaded.attempts);
  });
}

/** Replaces the current picture question after a browser image load failure. */
export async function replacePracticeQuestion(sessionId: string, questionId: string) {
  await enableForeignKeys();
  return db.transaction(async (tx) => {
    const loaded = await loadSession(tx, sessionId);
    if (!loaded) throw new PracticeError(404, "Practice session not found.");
    const { session, questions, attempts } = loaded;
    const index = questions.findIndex((q) => q.id === questionId);
    if (index === -1) throw new PracticeError(404, "Question not found in this session.");
    const question = questions[index];
    if (session.status !== "active" || attempts.some((a) => a.questionId === questionId)) {
      throw new PracticeError(409, "Only the current unanswered question can be replaced.");
    }
    if (question.position !== attempts.length) {
      throw new PracticeError(409, "Only the current question can be replaced.");
    }
    const snapshot = parseSnapshot(question);
    if (snapshot.type !== "picture_choice") return buildView(session, questions, attempts);

    const pool: PracticeWord[] = await loadPracticeWords(tx);
    const target: PracticeWord =
      pool.find((w) => w.id === question.wordId) ?? {
        id: question.wordId ?? questionId,
        word: snapshot.feedback.word,
        tag: snapshot.feedback.tag,
        meaning: snapshot.feedback.meaning,
        synonyms: [],
        antonyms: [],
        inASentence: "",
        imageUrl: null,
        imageCaption: null,
      };
    const replacement = buildReplacementQuestion(target, pool, seededRng(randomInt(2 ** 31)), [
      "picture_choice",
    ]);
    const [updated] = await tx
      .update(practiceQuestions)
      .set({ snapshot: replacement, exerciseType: replacement.type })
      .where(eq(practiceQuestions.id, questionId))
      .returning();
    questions[index] = updated;
    return buildView(session, questions, attempts);
  });
}

export async function getPracticeStats(now = new Date()) {
  await enableForeignKeys();
  const [sessions, regularAttempts, dailyAttempts] = await Promise.all([
    db
      .select({ status: practiceSessions.status })
      .from(practiceSessions)
      .where(eq(practiceSessions.status, "completed")),
    db
      .select({ outcome: practiceAttempts.outcome, answeredAt: practiceAttempts.answeredAt })
      .from(practiceAttempts),
    db
      .select({ outcome: dailyPracticeQuestions.outcome, answeredAt: dailyPracticeQuestions.answeredAt })
      .from(dailyPracticeQuestions),
  ]);
  const attempts = [
    ...regularAttempts,
    ...dailyAttempts.filter((attempt): attempt is { outcome: PracticeOutcome; answeredAt: string } =>
      attempt.outcome !== null && attempt.answeredAt !== null),
  ];
  const today = localDateKey(now, REVIEW_TIME_ZONE);
  const todays = attempts.filter(
    (a) => localDateKey(new Date(a.answeredAt), REVIEW_TIME_ZONE) === today,
  );
  const overall = summarizeOutcomes(attempts.map((a) => a.outcome), attempts.length);
  const daily = summarizeOutcomes(todays.map((a) => a.outcome), todays.length);
  return {
    completedSessions: sessions.length,
    answered: overall.answered,
    correct: overall.correct,
    incorrect: overall.incorrect,
    skipped: overall.skipped,
    accuracy: overall.accuracy,
    today: { answered: daily.answered, correct: daily.correct, accuracy: daily.accuracy },
  };
}
