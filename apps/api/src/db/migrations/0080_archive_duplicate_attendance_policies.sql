-- Audit ATT-07: concurrent first reads of attendance settings each created the
-- built-in default company policy, leaving several identical published copies.
-- Archive every copy except the earliest. A row is archived only when every
-- configuration column matches an earlier published company policy with the
-- same name, version and effective date, so policy resolution does not change.
-- Rows are archived, never deleted.
UPDATE `attendance_policies` AS `dup`
JOIN `attendance_policies` AS `keep`
  ON `keep`.`tenant_id` = `dup`.`tenant_id`
  AND `keep`.`company_id` = `dup`.`company_id`
  AND `keep`.`scope` = 'company'
  AND `keep`.`scope_id` IS NULL
  AND `keep`.`status` = 'published'
  AND (
    `keep`.`created_at` < `dup`.`created_at`
    OR (`keep`.`created_at` = `dup`.`created_at` AND `keep`.`id` < `dup`.`id`)
  )
  AND `keep`.`policy_name` = `dup`.`policy_name`
  AND `keep`.`version` = `dup`.`version`
  AND `keep`.`effective_from` = `dup`.`effective_from`
  AND `keep`.`description` <=> `dup`.`description`
  AND `keep`.`overrides_priority` <=> `dup`.`overrides_priority`
  AND `keep`.`capture_methods` <=> `dup`.`capture_methods`
  AND `keep`.`break_deduction_method` <=> `dup`.`break_deduction_method`
  AND `keep`.`enable_late_tracking` <=> `dup`.`enable_late_tracking`
  AND `keep`.`grace_period_minutes` <=> `dup`.`grace_period_minutes`
  AND `keep`.`enable_early_exit_tracking` <=> `dup`.`enable_early_exit_tracking`
  AND `keep`.`half_day_threshold_hours` <=> `dup`.`half_day_threshold_hours`
  AND `keep`.`full_day_threshold_hours` <=> `dup`.`full_day_threshold_hours`
  AND `keep`.`missing_punch_policy` <=> `dup`.`missing_punch_policy`
  AND `keep`.`allow_regularization` <=> `dup`.`allow_regularization`
  AND `keep`.`regularization_cutoff_days` <=> `dup`.`regularization_cutoff_days`
  AND `keep`.`requires_approval` <=> `dup`.`requires_approval`
  AND `keep`.`penalty_rules` <=> `dup`.`penalty_rules`
  AND `keep`.`od_rules` <=> `dup`.`od_rules`
  AND `keep`.`classification_rules` <=> `dup`.`classification_rules`
SET `dup`.`status` = 'archived', `dup`.`is_active` = false, `dup`.`updated_at` = now()
WHERE `dup`.`scope` = 'company'
  AND `dup`.`scope_id` IS NULL
  AND `dup`.`status` = 'published';
