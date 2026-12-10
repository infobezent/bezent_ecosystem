ALTER TABLE `employee_leave_requests` ADD `attachment_name` varchar(255);--> statement-breakpoint
ALTER TABLE `employee_leave_requests` ADD `attachment_mime_type` varchar(100);--> statement-breakpoint
ALTER TABLE `employee_leave_requests` ADD `attachment_size_bytes` int;--> statement-breakpoint
ALTER TABLE `employee_leave_requests` ADD `attachment_storage_key` varchar(500);