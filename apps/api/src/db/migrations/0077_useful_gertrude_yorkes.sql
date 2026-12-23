ALTER TABLE `employee_documents` ADD `attachment_name` varchar(255);--> statement-breakpoint
ALTER TABLE `employee_documents` ADD `attachment_mime_type` varchar(100);--> statement-breakpoint
ALTER TABLE `employee_documents` ADD `attachment_size_bytes` int;--> statement-breakpoint
ALTER TABLE `employee_documents` ADD `attachment_storage_key` varchar(500);--> statement-breakpoint
CREATE INDEX `idx_employee_documents_attachment_key` ON `employee_documents` (`attachment_storage_key`);