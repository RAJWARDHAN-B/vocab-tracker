CREATE TABLE `gre_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`question_id` text NOT NULL,
	`answers` text NOT NULL,
	`correct` integer NOT NULL,
	`answered_at` text NOT NULL,
	FOREIGN KEY (`question_id`) REFERENCES `gre_questions`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "gre_attempts_correct_check" CHECK("gre_attempts"."correct" IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gre_attempts_question_unique` ON `gre_attempts` (`question_id`);--> statement-breakpoint
CREATE TABLE `gre_questions` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`content_hash` text NOT NULL,
	`content` text NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT "gre_questions_type_check" CHECK("gre_questions"."type" IN ('se', 'tc'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gre_questions_content_hash_unique` ON `gre_questions` (`content_hash`);--> statement-breakpoint
CREATE INDEX `gre_questions_type_idx` ON `gre_questions` (`type`);