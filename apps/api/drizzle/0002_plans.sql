-- Plans (docs/PLANS_DESIGN.md): Free, Premium and Ultra set how many AI notes tries a coach gets each month.
-- Analyses are never counted. The admin sets each plan's number and may set a custom number for one coach.
CREATE TABLE `plans` (
	`id` text PRIMARY KEY NOT NULL CHECK (`id` IN ('free', 'premium', 'ultra')),
	`label` text NOT NULL,
	`ai_tries_month` integer,
	`vision_allowed` integer DEFAULT 0 NOT NULL,
	`updated_by` text REFERENCES `users`(`id`) ON DELETE SET NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `plans` (`id`, `label`, `ai_tries_month`, `vision_allowed`, `updated_by`, `updated_at`) VALUES
	('free', 'Free', 10, 0, NULL, CAST(strftime('%s', 'now') AS INTEGER) * 1000),
	('premium', 'Premium', 60, 1, NULL, CAST(strftime('%s', 'now') AS INTEGER) * 1000),
	('ultra', 'Ultra', 300, 1, NULL, CAST(strftime('%s', 'now') AS INTEGER) * 1000);
--> statement-breakpoint
ALTER TABLE `users` ADD `plan` text DEFAULT 'free' NOT NULL CHECK (`plan` IN ('free', 'premium', 'ultra'));
--> statement-breakpoint
ALTER TABLE `users` ADD `ai_allowance` integer;
--> statement-breakpoint
-- coaches who exist today keep the 60 a month they had, so nothing changes for them on the day of the update
UPDATE `users` SET `plan` = 'premium' WHERE `role` = 'coach';
--> statement-breakpoint
CREATE TABLE `ai_usage` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE CASCADE,
	`analysis_id` text REFERENCES `analyses`(`id`) ON DELETE SET NULL,
	`month` text NOT NULL,
	`status` text NOT NULL CHECK (`status` IN ('reserved', 'used', 'refunded')),
	`with_photos` integer DEFAULT 0 NOT NULL,
	`reason` text,
	`tokens_in` integer DEFAULT 0 NOT NULL,
	`tokens_out` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`settled_at` integer
);
--> statement-breakpoint
CREATE INDEX `ai_usage_user_month` ON `ai_usage` (`user_id`, `month`);
--> statement-breakpoint
CREATE INDEX `ai_usage_month` ON `ai_usage` (`month`);
--> statement-breakpoint
-- this month's AI notes (India time) count against this month's tries; earlier months are not copied
INSERT INTO `ai_usage` (`id`, `user_id`, `analysis_id`, `month`, `status`, `with_photos`, `reason`, `tokens_in`, `tokens_out`, `created_at`, `settled_at`)
SELECT 'mig' || lower(hex(randomblob(10))), a.`coach_id`, i.`analysis_id`,
	strftime('%Y-%m', i.`created_at` / 1000 + 19800, 'unixepoch'), 'used', 0, 'before plans', i.`tokens_in`, i.`tokens_out`, i.`created_at`, i.`created_at`
FROM `insights` i JOIN `analyses` a ON a.`id` = i.`analysis_id`
WHERE i.`source` = 'llm' AND strftime('%Y-%m', i.`created_at` / 1000 + 19800, 'unixepoch') = strftime('%Y-%m', 'now', '+330 minutes');
--> statement-breakpoint
-- old values for Activity ("Free → Premium")
ALTER TABLE `audit_log` ADD `detail` text;
--> statement-breakpoint
-- the per-coach setting is replaced by plans; the site-wide limit (ai_limit_total_month) stays
DELETE FROM `settings` WHERE `key` = 'ai_limit_coach_month';
