CREATE TABLE `recruitment_staged_resumes` (
	`id` varchar(64) NOT NULL,
	`tenant_id` varchar(64) NOT NULL,
	`company_id` varchar(64) NOT NULL,
	`storage_key` varchar(500) NOT NULL,
	`file_name` varchar(255) NOT NULL,
	`mime_type` varchar(120) NOT NULL,
	`size_bytes` int NOT NULL,
	`scan_status` enum('pending','clean','infected','scan_failed') NOT NULL DEFAULT 'pending',
	`attached_candidate_id` varchar(64),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `recruitment_staged_resumes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `candidate_applications` ADD `cooldown_flagged` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `candidate_applications` ADD `cooldown_flag_reason` varchar(255);--> statement-breakpoint
ALTER TABLE `candidates` ADD `company_id` varchar(64);--> statement-breakpoint
ALTER TABLE `candidates` ADD `normalized_email` varchar(255);--> statement-breakpoint
ALTER TABLE `candidates` ADD `normalized_phone` varchar(50);--> statement-breakpoint
ALTER TABLE `candidates` ADD `resume_storage_key` varchar(500);--> statement-breakpoint
ALTER TABLE `candidates` ADD `resume_mime_type` varchar(120);--> statement-breakpoint
ALTER TABLE `candidates` ADD `resume_size_bytes` int;--> statement-breakpoint
ALTER TABLE `candidates` ADD `resume_uploaded_at` timestamp;--> statement-breakpoint
ALTER TABLE `candidates` ADD `scan_status` enum('pending','clean','infected','scan_failed') DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `candidate_applications` ADD CONSTRAINT `idx_candidate_apps_cand_req` UNIQUE(`candidate_id`,`requisition_id`);--> statement-breakpoint
ALTER TABLE `candidates` ADD CONSTRAINT `idx_candidates_company_norm_email` UNIQUE(`company_id`,`normalized_email`);--> statement-breakpoint
ALTER TABLE `recruitment_staged_resumes` ADD CONSTRAINT `recruitment_staged_resumes_company_id_companies_id_fk` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_staged_resumes_tenant_comp` ON `recruitment_staged_resumes` (`tenant_id`,`company_id`);--> statement-breakpoint
CREATE INDEX `idx_staged_resumes_orphan` ON `recruitment_staged_resumes` (`attached_candidate_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `candidates` ADD CONSTRAINT `candidates_company_id_companies_id_fk` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE cascade ON UPDATE no action;