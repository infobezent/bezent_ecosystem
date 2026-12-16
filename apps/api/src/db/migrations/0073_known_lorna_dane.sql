CREATE TABLE `rate_limit_buckets` (
	`bucket_key` varchar(255) NOT NULL,
	`hits` int NOT NULL DEFAULT 0,
	`window_reset_at` timestamp NOT NULL,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `rate_limit_buckets_bucket_key` PRIMARY KEY(`bucket_key`)
);
--> statement-breakpoint
ALTER TABLE `candidates` ADD `legal_hold` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `candidates` ADD `anonymized_at` timestamp;--> statement-breakpoint
ALTER TABLE `recruitment_settings` ADD `daily_cap_notified_date` varchar(10);