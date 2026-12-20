CREATE TABLE `daily_practice_questions` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`position` integer NOT NULL,
	`word_id` text,
	`snapshot` text NOT NULL,
	`submitted_answer` text,
	`outcome` text,
	`answered_at` text,
	FOREIGN KEY (`session_id`) REFERENCES `daily_practice_sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`word_id`) REFERENCES `words`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `daily_practice_questions_session_position_unique` ON `daily_practice_questions` (`session_id`,`position`);--> statement-breakpoint
CREATE INDEX `daily_practice_questions_word_idx` ON `daily_practice_questions` (`word_id`);--> statement-breakpoint
CREATE TABLE `daily_practice_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`local_day` text NOT NULL,
	`elapsed_ms` integer DEFAULT 0 NOT NULL,
	`active_at` text,
	`started_at` text NOT NULL,
	`completed_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `daily_practice_sessions_local_day_unique` ON `daily_practice_sessions` (`local_day`);