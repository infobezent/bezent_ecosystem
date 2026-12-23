CREATE TABLE `employee_educations` (
	`id` varchar(64) NOT NULL,
	`tenant_id` varchar(64) NOT NULL,
	`company_id` varchar(64) NOT NULL,
	`employee_id` varchar(64) NOT NULL,
	`qualification_level` varchar(100) NOT NULL,
	`degree_course` varchar(200),
	`specialisation` varchar(200),
	`institution` varchar(255) NOT NULL,
	`year_of_passing` varchar(10),
	`score` varchar(50),
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `employee_educations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `employee_educations` ADD CONSTRAINT `employee_educations_company_id_companies_id_fk` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employee_educations` ADD CONSTRAINT `employee_educations_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_emp_edu_tenant_company` ON `employee_educations` (`tenant_id`,`company_id`);--> statement-breakpoint
CREATE INDEX `idx_emp_edu_employee` ON `employee_educations` (`employee_id`);