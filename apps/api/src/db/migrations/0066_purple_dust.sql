CREATE TABLE `recruitment_assessments` (
	`id` varchar(64) NOT NULL,
	`tenant_id` varchar(64) NOT NULL,
	`company_id` varchar(64) NOT NULL,
	`application_id` varchar(64),
	`candidate_id` varchar(64) NOT NULL,
	`job_requisition_id` varchar(64),
	`title` varchar(255) NOT NULL,
	`type` enum('coding_challenge','design_project','take_home_assignment','aptitude_cognitive','domain_case_study') NOT NULL,
	`status` enum('assigned','in_progress','submitted','under_review','evaluated','expired') NOT NULL DEFAULT 'assigned',
	`platform` varchar(120) NOT NULL,
	`test_link` varchar(500),
	`instructions` text,
	`assigned_date` varchar(20) NOT NULL,
	`due_date` varchar(20) NOT NULL,
	`submitted_date` varchar(20),
	`submission_url` varchar(500),
	`submission_notes` text,
	`evaluator_name` varchar(150),
	`evaluator_role` varchar(150),
	`score` int,
	`max_score` int NOT NULL DEFAULT 100,
	`decision` enum('passed','failed','needs_follow_up'),
	`criteria_scores` json,
	`evaluator_feedback` text,
	`evaluated_date` varchar(20),
	`created_by` varchar(64),
	`updated_by` varchar(64),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `recruitment_assessments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `recruitment_offers` (
	`id` varchar(64) NOT NULL,
	`tenant_id` varchar(64) NOT NULL,
	`company_id` varchar(64) NOT NULL,
	`offer_number` varchar(50) NOT NULL,
	`application_id` varchar(64),
	`candidate_id` varchar(64) NOT NULL,
	`job_requisition_id` varchar(64),
	`job_title` varchar(255) NOT NULL,
	`department` varchar(150) NOT NULL DEFAULT 'General',
	`designation_level` varchar(100),
	`work_location` varchar(255),
	`employment_type` varchar(50) NOT NULL DEFAULT 'full_time',
	`currency` varchar(10) NOT NULL DEFAULT 'INR',
	`compensation` json NOT NULL,
	`approval_chain` json NOT NULL,
	`status` enum('draft','pending_approval','approved','sent','accepted','declined','expired','revoked') NOT NULL DEFAULT 'draft',
	`offered_date` varchar(20),
	`expiry_date` varchar(20) NOT NULL,
	`target_joining_date` varchar(20) NOT NULL,
	`accepted_date` varchar(20),
	`declined_reason` text,
	`notes` text,
	`created_by` varchar(64),
	`updated_by` varchar(64),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `recruitment_offers_id` PRIMARY KEY(`id`),
	CONSTRAINT `idx_recruitment_offers_comp_num` UNIQUE(`company_id`,`offer_number`)
);
--> statement-breakpoint
CREATE TABLE `recruitment_talent_pool` (
	`id` varchar(64) NOT NULL,
	`tenant_id` varchar(64) NOT NULL,
	`company_id` varchar(64) NOT NULL,
	`talent_number` varchar(50) NOT NULL,
	`candidate_id` varchar(64),
	`full_name` varchar(200) NOT NULL,
	`email` varchar(255) NOT NULL,
	`phone` varchar(50),
	`current_title` varchar(200),
	`current_company` varchar(200),
	`location` varchar(200),
	`experience_years` int NOT NULL DEFAULT 0,
	`source` enum('silver_medalist','past_applicant','referral','sourced','executive_network') NOT NULL DEFAULT 'past_applicant',
	`status` enum('available','passive','re_engaged','do_not_contact') NOT NULL DEFAULT 'available',
	`primary_role` varchar(200) NOT NULL,
	`skills` json NOT NULL,
	`tags` json NOT NULL,
	`previous_application` json,
	`consent_status` enum('active_consent','consent_expiring_soon','consent_expired','revoked') NOT NULL DEFAULT 'active_consent',
	`consent_granted_date` varchar(20) NOT NULL,
	`consent_expiry_date` varchar(20) NOT NULL,
	`consent_source` varchar(120) DEFAULT 'Candidate Portal',
	`engagement_history` json NOT NULL,
	`notes` text,
	`created_by` varchar(64),
	`updated_by` varchar(64),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `recruitment_talent_pool_id` PRIMARY KEY(`id`),
	CONSTRAINT `idx_recruitment_talent_comp_num` UNIQUE(`company_id`,`talent_number`)
);
--> statement-breakpoint
ALTER TABLE `recruitment_assessments` ADD CONSTRAINT `recruitment_assessments_company_id_companies_id_fk` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recruitment_assessments` ADD CONSTRAINT `recruitment_assessments_candidate_id_candidates_id_fk` FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recruitment_assessments` ADD CONSTRAINT `fk_rec_asmt_app` FOREIGN KEY (`application_id`) REFERENCES `candidate_applications`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recruitment_assessments` ADD CONSTRAINT `fk_rec_asmt_req` FOREIGN KEY (`job_requisition_id`) REFERENCES `job_requisitions`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recruitment_offers` ADD CONSTRAINT `recruitment_offers_company_id_companies_id_fk` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recruitment_offers` ADD CONSTRAINT `recruitment_offers_candidate_id_candidates_id_fk` FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recruitment_offers` ADD CONSTRAINT `fk_rec_offers_app` FOREIGN KEY (`application_id`) REFERENCES `candidate_applications`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recruitment_offers` ADD CONSTRAINT `fk_rec_offers_req` FOREIGN KEY (`job_requisition_id`) REFERENCES `job_requisitions`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recruitment_talent_pool` ADD CONSTRAINT `recruitment_talent_pool_company_id_companies_id_fk` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recruitment_talent_pool` ADD CONSTRAINT `recruitment_talent_pool_candidate_id_candidates_id_fk` FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_recruitment_asmt_tenant_comp` ON `recruitment_assessments` (`tenant_id`,`company_id`);--> statement-breakpoint
CREATE INDEX `idx_recruitment_asmt_cand` ON `recruitment_assessments` (`candidate_id`);--> statement-breakpoint
CREATE INDEX `idx_recruitment_asmt_status` ON `recruitment_assessments` (`company_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_recruitment_offers_tenant_comp` ON `recruitment_offers` (`tenant_id`,`company_id`);--> statement-breakpoint
CREATE INDEX `idx_recruitment_offers_cand` ON `recruitment_offers` (`candidate_id`);--> statement-breakpoint
CREATE INDEX `idx_recruitment_offers_status` ON `recruitment_offers` (`company_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_recruitment_talent_tenant_comp` ON `recruitment_talent_pool` (`tenant_id`,`company_id`);--> statement-breakpoint
CREATE INDEX `idx_recruitment_talent_status` ON `recruitment_talent_pool` (`company_id`,`status`);