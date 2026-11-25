CREATE TABLE `analyses` (
	`id` text PRIMARY KEY NOT NULL,
	`athlete_id` text NOT NULL,
	`coach_id` text NOT NULL,
	`view` text NOT NULL,
	`surface` text NOT NULL,
	`speed_kmh` real,
	`fps` real NOT NULL,
	`stride_count` integer NOT NULL,
	`engine_version` text NOT NULL,
	`prompt_version` text,
	`quality_json` text NOT NULL,
	`metrics_json` text NOT NULL,
	`result_json` text NOT NULL,
	`keypoints_ref` text,
	`keyframes_json` text NOT NULL,
	`video_ref` text,
	`keep_video` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'complete' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`athlete_id`) REFERENCES `athletes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`coach_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `analyses_athlete_idx` ON `analyses` (`athlete_id`);--> statement-breakpoint
CREATE INDEX `analyses_coach_idx` ON `analyses` (`coach_id`);--> statement-breakpoint
CREATE TABLE `athletes` (
	`id` text PRIMARY KEY NOT NULL,
	`coach_id` text NOT NULL,
	`name` text NOT NULL,
	`height_cm` real NOT NULL,
	`weight_kg` real,
	`date_of_birth` text,
	`typical_pace_s_per_km` real,
	`goals` text,
	`notes` text,
	`consent_at` integer NOT NULL,
	`guardian_consent_at` integer,
	`created_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`coach_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `athletes_coach_idx` ON `athletes` (`coach_id`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text,
	`action` text NOT NULL,
	`target_type` text,
	`target_id` text,
	`ip` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `drills` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`targets_json` text DEFAULT '[]' NOT NULL,
	`level` text DEFAULT 'all' NOT NULL,
	`video_url` text,
	`active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `insights` (
	`id` text PRIMARY KEY NOT NULL,
	`analysis_id` text NOT NULL,
	`source` text NOT NULL,
	`provider` text,
	`model` text,
	`prompt_version` text NOT NULL,
	`input_hash` text NOT NULL,
	`output_json` text NOT NULL,
	`fallback_reason` text,
	`tokens_in` integer DEFAULT 0 NOT NULL,
	`tokens_out` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`analysis_id`) REFERENCES `analyses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `insights_analysis_idx` ON `insights` (`analysis_id`);--> statement-breakpoint
CREATE INDEX `insights_hash_idx` ON `insights` (`input_hash`);--> statement-breakpoint
CREATE TABLE `login_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `login_attempts_key_idx` ON `login_attempts` (`key`);--> statement-breakpoint
CREATE TABLE `reference_bands` (
	`id` text PRIMARY KEY NOT NULL,
	`metric_key` text NOT NULL,
	`view` text NOT NULL,
	`unit` text,
	`source` text,
	`low` real NOT NULL,
	`high` real NOT NULL,
	`tolerance` real NOT NULL,
	`pace_slope` real DEFAULT 0 NOT NULL,
	`evidence_weight` real DEFAULT 1 NOT NULL,
	`direction_low` text DEFAULT '' NOT NULL,
	`direction_high` text DEFAULT '' NOT NULL,
	`explain_within` text DEFAULT '' NOT NULL,
	`explain_low` text DEFAULT '' NOT NULL,
	`explain_high` text DEFAULT '' NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bands_metric_view_idx` ON `reference_bands` (`metric_key`,`view`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`user_agent` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_hash_unique` ON `sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `share_links` (
	`id` text PRIMARY KEY NOT NULL,
	`analysis_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`analysis_id`) REFERENCES `analyses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `share_links_token_hash_unique` ON `share_links` (`token_hash`);--> statement-breakpoint
CREATE INDEX `share_analysis_idx` ON `share_links` (`analysis_id`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`must_change_password` integer DEFAULT true NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	`last_login_at` integer,
	`password_changed_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);