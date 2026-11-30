import { createHash, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm";
import { db, enableForeignKeys } from "@/db/client";
import { greAttempts, greQuestions } from "@/db/schema";
import {
  canonicalGreAnswers,
  type GreQuestionInput,
  type GreType,
  publicGreQuestion,
  validGreAnswers,
} from "@/lib/gre-validation";

export class GreError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function createGreQuestion(question: GreQuestionInput) {
  await enableForeignKeys();
  const normalized = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  // Ignore option order/IDs and answer-key changes when recognizing an upload retry.
  const contentHash = createHash("sha256").update(JSON.stringify({
    type: question.type,
    passage: normalized(question.passage),
    options: question.options.map((group) => group.map((o) => normalized(o.text)).sort()),
  })).digest("hex");
  const rows = await db.insert(greQuestions).values({
    id: randomUUID(),
    type: question.type,
    contentHash,
    content: question,
    createdAt: new Date().toISOString(),
  }).onConflictDoNothing({ target: greQuestions.contentHash }).returning({ id: greQuestions.id });
  if (rows[0]) return { status: "created" as const, id: rows[0].id };
  const [existing] = await db.select({ id: greQuestions.id }).from(greQuestions)
    .where(eq(greQuestions.contentHash, contentHash));
  if (!existing) throw new Error("Duplicate GRE question could not be retrieved.");
  return { status: "duplicate" as const, id: existing.id };
}

export async function listGreQuestions(type?: GreType, limit = 20, offset = 0, agent = false) {
  await enableForeignKeys();
  const where = type ? eq(greQuestions.type, type) : undefined;
  const [rows, totals] = await Promise.all([
    db.select({ question: greQuestions, attempt: greAttempts }).from(greQuestions)
      .leftJoin(greAttempts, eq(greAttempts.questionId, greQuestions.id))
      .where(where)
      .orderBy(asc(sql`CASE WHEN ${greAttempts.id} IS NULL THEN 0 ELSE 1 END`), desc(greQuestions.createdAt), asc(greQuestions.id))
      .limit(limit).offset(offset),
    db.select({ total: count() }).from(greQuestions).where(where),
  ]);
  return {
    questions: rows.map(({ question, attempt }) => ({
      ...(agent ? { id: question.id, ...question.content } : publicGreQuestion(question.id, question.content)),
      solved: !!attempt,
      correct: attempt?.correct ?? null,
    })),
    total: totals[0].total,
    limit,
    offset,
  };
}

export type GreResult = {
  answers: string[][];
  correct: boolean;
  correct_answers: string[][];
  explanation: string;
};

export async function getGreStats() {
  await enableForeignKeys();
  return db.select({
    type: greQuestions.type,
    total: count(),
    solved: count(greAttempts.id),
    correct: sql<number>`coalesce(sum(${greAttempts.correct}), 0)`.mapWith(Number),
  }).from(greQuestions)
    .leftJoin(greAttempts, eq(greAttempts.questionId, greQuestions.id))
    .groupBy(greQuestions.type);
}

export async function getGreQuestion(id: string) {
  await enableForeignKeys();
  const [row] = await db.select({ question: greQuestions, attempt: greAttempts }).from(greQuestions)
    .leftJoin(greAttempts, eq(greAttempts.questionId, greQuestions.id))
    .where(eq(greQuestions.id, id));
  if (!row) return null;
  const { question, attempt } = row;
  const [next] = await db.select({ id: greQuestions.id }).from(greQuestions)
    .leftJoin(greAttempts, eq(greAttempts.questionId, greQuestions.id))
    .where(and(eq(greQuestions.type, question.type), isNull(greAttempts.id), sql`${greQuestions.id} != ${id}`))
    .orderBy(asc(greQuestions.createdAt), asc(greQuestions.id)).limit(1);
  const result: GreResult | null = attempt ? {
    answers: attempt.answers,
    correct: attempt.correct,
    correct_answers: question.content.correct_answers,
    explanation: question.content.explanation,
  } : null;
  return { question: publicGreQuestion(id, question.content), result, nextId: next?.id ?? null };
}

export type GreQuestionView = NonNullable<Awaited<ReturnType<typeof getGreQuestion>>>;

export async function submitGreAnswer(id: string, answers: string[][]) {
  await enableForeignKeys();
  const [question] = await db.select().from(greQuestions).where(eq(greQuestions.id, id));
  if (!question) throw new GreError(404, "GRE question not found.");
  if (!validGreAnswers(publicGreQuestion(id, question.content), answers)) {
    throw new GreError(400, "SE requires two distinct choices; TC requires one valid choice for every blank.");
  }
  const canonical = canonicalGreAnswers(answers);
  const correct = JSON.stringify(canonical) === JSON.stringify(canonicalGreAnswers(question.content.correct_answers));
  // The unique constraint makes simultaneous/lost-response retries safe without overwriting an attempt.
  await db.insert(greAttempts).values({
    id: randomUUID(), questionId: id, answers: canonical, correct, answeredAt: new Date().toISOString(),
  }).onConflictDoNothing({ target: greAttempts.questionId });
  const view = await getGreQuestion(id);
  if (!view?.result) throw new Error("The GRE answer was not persisted.");
  if (JSON.stringify(view.result.answers) !== JSON.stringify(canonical)) {
    throw new GreError(409, "This question is already solved. Reload to review your saved answer and explanation.");
  }
  return view;
}
