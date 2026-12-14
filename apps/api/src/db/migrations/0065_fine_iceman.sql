CREATE TABLE `company_ai_settings` (
	`id` varchar(64) NOT NULL,
	`tenant_id` varchar(64) NOT NULL,
	`company_id` varchar(64) NOT NULL,
	`enabled` boolean NOT NULL DEFAULT false,
	`strict_local_only` boolean NOT NULL DEFAULT true,
	`provider` varchar(32) NOT NULL DEFAULT 'gemini',
	`model` varchar(64) NOT NULL DEFAULT 'gemini-2.5-flash',
	`encrypted_api_key` text,
	`features` json NOT NULL,
	`updated_by_user_id` varchar(64),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `company_ai_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `company_ai_settings_company_idx` UNIQUE(`tenant_id`,`company_id`)
);
--> statement-breakpoint
ALTER TABLE `company_ai_settings` ADD CONSTRAINT `company_ai_settings_company_id_companies_id_fk` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE cascade ON UPDATE no action;