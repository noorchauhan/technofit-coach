-- disable-foreign-keys
-- Usernames: every account gets a unique username (required); email becomes optional.
-- SQLite cannot drop NOT NULL in place, so the users table is rebuilt (the standard 12-step procedure).
-- Existing accounts get the part of their email before "@" (lowercase); a clash gets the first 4 id characters.
CREATE TABLE `users_new` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`email` text,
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
INSERT INTO `users_new` (`id`, `username`, `email`, `name`, `password_hash`, `role`, `is_active`, `must_change_password`, `created_by`, `created_at`, `last_login_at`, `password_changed_at`)
SELECT
	u.`id`,
	lower(CASE WHEN instr(u.`email`, '@') > 1 THEN substr(u.`email`, 1, instr(u.`email`, '@') - 1) ELSE u.`email` END)
		|| CASE WHEN (
			SELECT count(*) FROM `users` o
			WHERE lower(CASE WHEN instr(o.`email`, '@') > 1 THEN substr(o.`email`, 1, instr(o.`email`, '@') - 1) ELSE o.`email` END)
				= lower(CASE WHEN instr(u.`email`, '@') > 1 THEN substr(u.`email`, 1, instr(u.`email`, '@') - 1) ELSE u.`email` END)
			AND (o.`created_at` < u.`created_at` OR (o.`created_at` = u.`created_at` AND o.`id` < u.`id`))
		) > 0 THEN '-' || lower(substr(u.`id`, 1, 4)) ELSE '' END,
	CASE WHEN instr(u.`email`, '@') > 1 THEN lower(u.`email`) ELSE NULL END,
	u.`name`, u.`password_hash`, u.`role`, u.`is_active`, u.`must_change_password`, u.`created_by`, u.`created_at`, u.`last_login_at`, u.`password_changed_at`
FROM `users` u;
--> statement-breakpoint
DROP TABLE `users`;
--> statement-breakpoint
ALTER TABLE `users_new` RENAME TO `users`;
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);
