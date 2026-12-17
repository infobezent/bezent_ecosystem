CREATE TABLE `recruitment_candidate_counters` (
	`tenant_id` varchar(64) NOT NULL,
	`last_number` int NOT NULL DEFAULT 0,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `recruitment_candidate_counters_tenant_id` PRIMARY KEY(`tenant_id`)
);
