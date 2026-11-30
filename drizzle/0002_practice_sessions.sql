CREATE TABLE `practice_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`question_id` text NOT NULL,
	`submitted_answer` text,
	`outcome` text NOT NULL,
	`answered_at` text NOT NULL,
	FOREIGN KEY (`question_id`) REFERENCES `practice_questions`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "practice_attempts_outcome_check" CHECK("practice_attempts"."outcome" IN ('correct', 'incorrect', 'skipped'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `practice_attempts_question_unique` ON `practice_attempts` (`question_id`);--> statement-breakpoint
CREATE INDEX `practice_attempts_answered_at_idx` ON `practice_attempts` (`answered_at`);--> statement-breakpoint
CREATE TABLE `practice_questions` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`position` integer NOT NULL,
	`exercise_type` text NOT NULL,
	`word_id` text,
	`snapshot` text NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `practice_sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`word_id`) REFERENCES `words`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `practice_questions_session_position_unique` ON `practice_questions` (`session_id`,`position`);--> statement-breakpoint
CREATE TABLE `practice_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`settings` text NOT NULL,
	`planned_count` integer NOT NULL,
	`started_at` text NOT NULL,
	`ended_at` text,
	CONSTRAINT "practice_sessions_status_check" CHECK("practice_sessions"."status" IN ('active', 'completed', 'abandoned'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `practice_sessions_one_active` ON `practice_sessions` (`status`) WHERE status = 'active';--> statement-breakpoint
CREATE INDEX `practice_sessions_started_at_idx` ON `practice_sessions` (`started_at`);