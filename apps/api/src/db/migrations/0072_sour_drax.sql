ALTER TABLE `candidate_applications` ADD `consent_accepted_at` timestamp;--> statement-breakpoint
ALTER TABLE `candidate_applications` ADD `consent_version` varchar(40);--> statement-breakpoint
ALTER TABLE `candidate_applications` ADD `ai_consent_accepted` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `companies` ADD `slug` varchar(120);--> statement-breakpoint
ALTER TABLE `job_requisitions` ADD `is_compensation_public` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `recruitment_settings` ADD `public_daily_application_cap` int DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE `recruitment_staged_resumes` ADD `staging_token` varchar(128);--> statement-breakpoint
ALTER TABLE `recruitment_staged_resumes` ADD `expires_at` timestamp;--> statement-breakpoint
ALTER TABLE `companies` ADD CONSTRAINT `idx_companies_slug` UNIQUE(`slug`);--> statement-breakpoint
INSERT IGNORE INTO `recruitment_candidate_counters` (`tenant_id`, `last_number`)
SELECT `tenant_id`, COALESCE(MAX(CAST(SUBSTRING_INDEX(`candidate_number`, '-', -1) AS UNSIGNED)), 0)
FROM `candidates`
GROUP BY `tenant_id`;