CREATE TABLE `committee_ratings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`run_id` text NOT NULL,
	`holding_key` text NOT NULL,
	`role` text NOT NULL,
	`action` text NOT NULL,
	`score` real NOT NULL,
	`confidence` real NOT NULL,
	`rating_json` text NOT NULL,
	`rules_hash` text NOT NULL,
	`model_id` text NOT NULL,
	`notes` text NOT NULL,
	`rated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_committee_ratings_holding` ON `committee_ratings` (`holding_key`);