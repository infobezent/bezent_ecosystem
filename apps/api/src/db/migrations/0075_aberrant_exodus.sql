CREATE TABLE `employee_registered_devices` (
	`id` varchar(64) NOT NULL,
	`tenant_id` varchar(64) NOT NULL,
	`company_id` varchar(64) NOT NULL,
	`employee_id` varchar(64) NOT NULL,
	`device_token_hash` varchar(128) NOT NULL,
	`device_label` varchar(255) NOT NULL,
	`user_agent` varchar(512),
	`platform` varchar(64),
	`status` varchar(32) NOT NULL DEFAULT 'active',
	`registered_at` timestamp NOT NULL DEFAULT (now()),
	`last_used_at` timestamp NOT NULL DEFAULT (now()),
	`revoked_at` timestamp,
	`revoked_by` varchar(64),
	`revoke_reason` varchar(500),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `employee_registered_devices_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `attendance_security_settings` ADD `enforce_device_binding` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `employee_registered_devices` ADD CONSTRAINT `employee_registered_devices_company_id_companies_id_fk` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employee_registered_devices` ADD CONSTRAINT `employee_registered_devices_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_emp_reg_devices_emp` ON `employee_registered_devices` (`tenant_id`,`company_id`,`employee_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_emp_reg_devices_token` ON `employee_registered_devices` (`company_id`,`device_token_hash`,`status`);