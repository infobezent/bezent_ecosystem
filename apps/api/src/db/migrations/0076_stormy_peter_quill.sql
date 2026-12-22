CREATE TABLE `leave_approval_delegations` (
	`id` varchar(64) NOT NULL,
	`tenant_id` varchar(64) NOT NULL,
	`company_id` varchar(64) NOT NULL,
	`delegator_employee_id` varchar(64) NOT NULL,
	`delegate_employee_id` varchar(64) NOT NULL,
	`start_date` varchar(10) NOT NULL,
	`end_date` varchar(10) NOT NULL,
	`revoked_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `leave_approval_delegations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_leave_deleg_delegator` ON `leave_approval_delegations` (`company_id`,`delegator_employee_id`);--> statement-breakpoint
CREATE INDEX `idx_leave_deleg_delegate` ON `leave_approval_delegations` (`company_id`,`delegate_employee_id`);