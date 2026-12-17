ALTER TABLE `candidate_applications` ADD `jd_match_score` int;--> statement-breakpoint
ALTER TABLE `candidate_applications` ADD `matched_skills` json;--> statement-breakpoint
ALTER TABLE `candidate_applications` ADD `missing_skills` json;--> statement-breakpoint
ALTER TABLE `candidate_applications` ADD `match_reasons` json;--> statement-breakpoint
ALTER TABLE `candidate_applications` ADD `score_source` enum('local','gemini');--> statement-breakpoint
ALTER TABLE `candidates` ADD `scan_retry_count` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `candidates` ADD `parse_status` enum('pending','processing','done','failed','failed_no_text','skipped') DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `candidates` ADD `retry_count` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `candidates` ADD `max_retries` int DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE `candidates` ADD `last_parse_error` varchar(500);--> statement-breakpoint
ALTER TABLE `candidates` ADD `parsed_at` timestamp;--> statement-breakpoint
ALTER TABLE `candidates` ADD `parsed_resume_data` json;--> statement-breakpoint
ALTER TABLE `candidates` ADD `needs_review` boolean DEFAULT false NOT NULL;