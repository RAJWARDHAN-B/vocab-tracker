import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { WORD_TAGS } from "@/lib/validation";
import type { GreQuestionInput } from "@/lib/gre-validation";

export const words = sqliteTable(
  "words",
  {
    id: text("id").primaryKey(),
    word: text("word").notNull(),
    normalizedWord: text("normalized_word").notNull(),
    tag: text("tag", { enum: WORD_TAGS }),
    meaning: text("meaning").notNull(),
    synonyms: text("synonyms", { mode: "json" }).$type<string[]>().notNull(),
    antonyms: text("antonyms", { mode: "json" }).$type<string[]>().notNull(),
    example: text("example").notNull(),
    inASentence: text("in_a_sentence").notNull(),
    imageUrl: text("image_url"),
    imageCaption: text("image_caption"),
    nextReviewAt: text("next_review_at").notNull(),
    reviewIntervalDays: integer("review_interval_days").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("words_normalized_word_unique").on(table.normalizedWord),
    index("words_next_review_at_idx").on(table.nextReviewAt),
    index("words_tag_idx").on(table.tag),
  ],
);

export const reviews = sqliteTable(
  "reviews",
  {
    id: text("id").primaryKey(),
    wordId: text("word_id")
      .notNull()
      .references(() => words.id, { onDelete: "cascade" }),
    outcome: text("outcome", { enum: ["again", "got_it"] }).notNull(),
    reviewedAt: text("reviewed_at").notNull(),
  },
  (table) => [
    index("reviews_word_id_idx").on(table.wordId),
    index("reviews_reviewed_at_idx").on(table.reviewedAt),
    check("reviews_outcome_check", sql`${table.outcome} IN ('again', 'got_it')`),
  ],
);

export const apiRateLimits = sqliteTable("api_rate_limits", {
  id: text("id").primaryKey(),
  windowStart: integer("window_start").notNull(),
  requestCount: integer("request_count").notNull(),
});

export const studySessions = sqliteTable(
  "study_sessions",
  {
    id: text("id").primaryKey(),
    localDay: text("local_day").notNull(),
    startedAt: text("started_at").notNull(),
    completedAt: text("completed_at"),
  },
  (table) => [uniqueIndex("study_sessions_local_day_unique").on(table.localDay)],
);

export const PRACTICE_SESSION_STATUSES = ["active", "completed", "abandoned"] as const;
export const PRACTICE_OUTCOMES = ["correct", "incorrect", "skipped"] as const;

export const practiceSessions = sqliteTable(
  "practice_sessions",
  {
    id: text("id").primaryKey(),
    status: text("status", { enum: PRACTICE_SESSION_STATUSES }).notNull(),
    settings: text("settings", { mode: "json" })
      .$type<{ tag: string | null; dueFirst: boolean }>()
      .notNull(),
    plannedCount: integer("planned_count").notNull(),
    startedAt: text("started_at").notNull(),
    endedAt: text("ended_at"),
  },
  (table) => [
    uniqueIndex("practice_sessions_one_active")
      .on(table.status)
      .where(sql`status = 'active'`),
    index("practice_sessions_started_at_idx").on(table.startedAt),
    check(
      "practice_sessions_status_check",
      sql`${table.status} IN ('active', 'completed', 'abandoned')`,
    ),
  ],
);

export const practiceQuestions = sqliteTable(
  "practice_questions",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => practiceSessions.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    exerciseType: text("exercise_type").notNull(),
    wordId: text("word_id").references(() => words.id, { onDelete: "set null" }),
    snapshot: text("snapshot", { mode: "json" }).$type<unknown>().notNull(),
  },
  (table) => [
    uniqueIndex("practice_questions_session_position_unique").on(
      table.sessionId,
      table.position,
    ),
  ],
);

export const practiceAttempts = sqliteTable(
  "practice_attempts",
  {
    id: text("id").primaryKey(),
    questionId: text("question_id")
      .notNull()
      .references(() => practiceQuestions.id, { onDelete: "cascade" }),
    submittedAnswer: text("submitted_answer"),
    outcome: text("outcome", { enum: PRACTICE_OUTCOMES }).notNull(),
    answeredAt: text("answered_at").notNull(),
  },
  (table) => [
    uniqueIndex("practice_attempts_question_unique").on(table.questionId),
    index("practice_attempts_answered_at_idx").on(table.answeredAt),
    check(
      "practice_attempts_outcome_check",
      sql`${table.outcome} IN ('correct', 'incorrect', 'skipped')`,
    ),
  ],
);

export const dailyPracticeSessions = sqliteTable(
  "daily_practice_sessions",
  {
    id: text("id").primaryKey(),
    localDay: text("local_day").notNull(),
    elapsedMs: integer("elapsed_ms").notNull().default(0),
    activeAt: text("active_at"),
    startedAt: text("started_at").notNull(),
    completedAt: text("completed_at"),
  },
  (table) => [uniqueIndex("daily_practice_sessions_local_day_unique").on(table.localDay)],
);

export const dailyPracticeQuestions = sqliteTable(
  "daily_practice_questions",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull().references(() => dailyPracticeSessions.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    wordId: text("word_id").references(() => words.id, { onDelete: "set null" }),
    snapshot: text("snapshot", { mode: "json" }).$type<unknown>().notNull(),
    submittedAnswer: text("submitted_answer"),
    outcome: text("outcome", { enum: PRACTICE_OUTCOMES }),
    answeredAt: text("answered_at"),
  },
  (table) => [
    uniqueIndex("daily_practice_questions_session_position_unique").on(table.sessionId, table.position),
    index("daily_practice_questions_word_idx").on(table.wordId),
  ],
);

export const greQuestions = sqliteTable(
  "gre_questions",
  {
    id: text("id").primaryKey(),
    type: text("type", { enum: ["se", "tc"] }).notNull(),
    contentHash: text("content_hash").notNull(),
    content: text("content", { mode: "json" }).$type<GreQuestionInput>().notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("gre_questions_content_hash_unique").on(table.contentHash),
    index("gre_questions_type_idx").on(table.type),
    check("gre_questions_type_check", sql`${table.type} IN ('se', 'tc')`),
  ],
);

export const greAttempts = sqliteTable(
  "gre_attempts",
  {
    id: text("id").primaryKey(),
    questionId: text("question_id").notNull().references(() => greQuestions.id, { onDelete: "cascade" }),
    answers: text("answers", { mode: "json" }).$type<string[][]>().notNull(),
    correct: integer("correct", { mode: "boolean" }).notNull(),
    answeredAt: text("answered_at").notNull(),
  },
  (table) => [
    uniqueIndex("gre_attempts_question_unique").on(table.questionId),
    check("gre_attempts_correct_check", sql`${table.correct} IN (0, 1)`),
  ],
);
