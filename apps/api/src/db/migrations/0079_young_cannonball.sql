CREATE TABLE `ai_setup_plans` (
	`id` varchar(64) NOT NULL,
	`tenant_id` varchar(64) NOT NULL,
	`company_id` varchar(64) NOT NULL,
	`created_by_user_id` varchar(64) NOT NULL,
	`status` enum('ready','applying','applied','undoing') NOT NULL DEFAULT 'ready',
	`plan` json NOT NULL,
	`results` json,
	`approved_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `ai_setup_plans_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `ai_setup_plans` ADD CONSTRAINT `ai_setup_plans_company_id_companies_id_fk` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_ai_setup_plans_company` ON `ai_setup_plans` (`tenant_id`,`company_id`,`created_by_user_id`);