ALTER TABLE `employee_work_schedules` ADD `shift_id` varchar(64);--> statement-breakpoint
ALTER TABLE `hrms_shifts` ADD `weekly_off_config` json;