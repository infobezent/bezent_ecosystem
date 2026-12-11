# BEZENT Workforce & Attendance – Enterprise HR Audit

Nov 27, 2026 · @Bezent

## Scope and method

This is a read-only audit of the repository at `E:\Company\bezent_ecosystem` as it stood on 27 Nov 2026. No code was changed.

**How findings were verified**

- **Code-traced:** every finding cites the file and function it comes from. Paths are relative to `apps/api/src/applications/hrms/` unless stated.
- **Executed:** the daily attendance engine (`attendance/service/attendanceCalculation.service.ts`) was copied unchanged into an isolated workspace and run through 27 scenario cases with `tsx`. Results are in the Scenario test results section. The recalculation timezone path was reproduced by running the same conversion logic the service uses.
- **Not executed:** the app was not started, no database was available, and the repo's own test suites (about 90 backend test files) were not run. No end-to-end UI test was performed. Nothing below is reported as "passed" unless it was run.
- **Prior work reused:** `SETTINGS_AUDIT.md` (31 Oct 2026) was re-checked item by item against the current code. Its status is in its own section.

**Coverage limits:** files more than 7 folders below the repo root could not be copied out of your computer. That excludes `settings/attendance/tabs/*`, `settings/workforce/tabs/*`, `settings/workforce/api/*` and `employees/import/{service,routes}`. UI findings for those tabs are limited to the section shells and the APIs they call.

Severity uses your scale: Critical (data loss, security, wrong payroll-impacting attendance, major workflow failure), High, Medium, Low, Enhancement. Labour-law compliance (Indian Shops & Establishments, Factories Act OT rules, PF/ESI) is out of scope and needs separate validation.

## A. Overall assessment

Verdict: not ready for a live payroll month. Workforce records and the action workflow are close to usable; the attendance engine gives wrong day classifications in common situations, and its permission model lets line managers change company-wide attendance outcomes.

| Area                     | Rating                | One-line reason                                                                                                                      |
| ------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Product maturity         | Late beta             | Broad feature surface, strong test volume, but two classification engines and three shift sources still disagree                     |
| Workforce readiness      | Partial (about 60%)   | Create, edit, transfer, separation work with history; no promotion with grade/pay, no approval step, no auto-apply on effective date |
| Attendance readiness     | Not ready (about 40%) | Grace cliff, UTC recalculation, holiday and half-day leave gaps produce wrong statuses                                               |
| Operational completeness | Partial               | HR can run a day; month-end close needs manual workarounds and IT checks                                                             |
| Security posture         | Needs work            | Server-side tenant/company checks are solid; role scoping inside a company is too broad                                              |

**Major risks, in order**

1. **Wrong pay days.** One minute past grace turns a full day into a half day. Recalculating a day in an Indian company rewrites punch times to UTC and can flip present days to half days. Public holidays with no punch count as absent in the monthly summary.
2. **Managers can change company outcomes.** The `manager` system role can manually correct any employee's attendance, create overtime and comp-off policies, bulk-finalise days, and approve both stages of a two-stage regularization.
3. **Separated staff keep admin access.** Terminating an HR user does not remove their HR role; a startup job also re-activates memberships that admins disabled.
4. **Corrections do not stick.** A manual correction or approved regularization can be overwritten by the next recalculation.

**What is good:** company context is re-resolved from the database on every request; most attendance writes check the payroll lock; employee actions use versioning, stale-data checks, transactions and history; leave honours attendance locks; the overtime engine (rounding, caps, overlap checks) is carefully built; UI follows the design-system rules (0 inline styles found).

## Code architecture verdict

The architecture is sound in design and uneven in execution: about 6/10. Keep it; do not rewrite. The problems are duplicated sources of truth and very large files, both fixable module by module.

**What is good**

- Clear monorepo (`apps/web` React + Vite, `apps/api` Express), TypeScript throughout, MySQL + Drizzle with 63 ordered migrations.
- Every backend module uses the same folders: `routes / controller / service / repository / types / validation`. Platform code (auth, access, audit, tenants) is separate from HRMS.
- Security at the edge is well designed: `requireCompanyContext` re-checks membership, company and tenant status from MySQL on each request; router guards are deny-by-default (`requireReadWrite`).
- CI gate `verify` runs lint, format, typecheck, migrations, seed, tests and build against a real MySQL 8.4.
- Written rules (`AGENTS.md`, ADRs) and they are mostly followed in the UI: no `.css` under `applications/**`, no inline styles in HRMS.

**What needs fixing**

| Problem                        | Evidence                                                                                                                                                                                                                                      | Effect                                                                  |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Three shift stores             | `hrms_shifts` + assignments, legacy `employee_work_schedules`, and a JSON list in `attendance_general_settings.alert_preferences.shiftRosterConfig` (dual-written in `attendanceSettings.repository.ts` `createCompanyShift`, no transaction) | Daily and monthly results can use different shifts                      |
| Two day-classification engines | Daily: `attendanceCalculation.service.ts` uses policy thresholds. Monthly: `attendanceMonthlySummaryEngine.service.ts` uses fixed 480/240 minutes                                                                                             | Daily says half day, payroll summary says present (or the reverse)      |
| Two ways to change a job       | `PATCH /hrms/employees/:id` edits department, designation, location, manager, status and joining date directly; Employee Actions do the same with effective dates and clearance                                                               | HR can bypass the lifecycle workflow                                    |
| God files                      | `db/schema.ts` 5,902 lines / 136 tables; `attendance.repository.ts` 3,792 lines; `WorkforceOverviewPage.tsx` 2,857 lines; `MonthlyAttendanceSummaryPage.tsx` 2,722 lines                                                                      | Slow reviews, merge conflicts, hidden coupling                          |
| Layer leaks                    | 36 direct `getDb()` calls inside attendance services (for example the regularization service queries `employees`)                                                                                                                             | Breaks AGENTS.md Article 13; hard to test                               |
| Silent fallbacks               | `attendancePolicy.service.ts` returns a hard-coded policy on any error; `shiftSchedule.provider.ts` swallows errors and uses a 09:00–18:00 UTC default; 30 empty `catch {}` blocks in the HRMS API files reviewed                             | A database hiccup silently produces wrong attendance; breaks Article 18 |
| UTC date handling              | 67 uses of `toISOString().slice(0, 10)` across 24 attendance files; punch queries use UTC day windows                                                                                                                                         | Wrong "today" between 00:00 and 05:30 IST; night shifts split           |
| Jobs in the web process        | `main.ts` starts 6 `setInterval` sweeps on every API instance; no lock; 2 leave sweeps are not stopped on shutdown                                                                                                                            | Duplicate runs when scaled to 2+ instances                              |
| Write-on-read                  | Directory listing activates due employees (`employee.service.ts` `activateDueEmployees`); policy resolution inserts a policy if none exists                                                                                                   | Activation depends on someone opening a page                            |
| Unused guard                   | `requireModuleEntitlement` is defined in `access.middleware.ts` but not applied to any router reviewed                                                                                                                                        | A plan without Attendance can still call Attendance APIs                |
| Fragmented audit               | 8 attendance audit tables plus platform `audit_logs`; Workforce settings have none                                                                                                                                                            | No single "who changed what" view for HR                                |
| Routing                        | `hrmsRoutes.tsx` chooses pages through a 45-branch nested ternary                                                                                                                                                                             | Every new page edits one fragile expression                             |

Validation is hand-written per field; the README mentions Zod but the API does not depend on it. That is acceptable if kept consistent, but the 500–600-line validators are a maintenance cost.

## Critical findings

Seven issues can pay people wrongly or give the wrong people control. Each was traced in code; C1 and C2 were also executed.

### C1 · One minute past grace turns a full day into a half day

- **Where:** `attendance/service/attendanceCalculation.service.ts` `calculate()`, the `effectiveFullDayThreshold` line. When `isLate` is true the full-day bar is the full 8 h; otherwise it is 8 h minus the grace.
- **Steps (executed):** shift 09:00–18:00, 60 min break, grace 15, full day 8 h. Punch 09:15–18:00 → present. Punch 09:16–18:00 → **half\_day** (464 min worked).
- **Expected:** a late mark (counted toward late penalties), status present. Most companies treat lateness and short hours separately.
- **Business impact:** half a day's pay lost for one minute; late penalties then deduct again.
- **Fix:** compare worked hours to the full-day bar independent of lateness, or make "late reduces full-day bar" an explicit, default-off policy option.
- **Acceptance:** 09:16–18:00 with default policy = present + late 16 min; a test covers 09:14, 09:15, 09:16 and 09:46.

### C2 · "Recalculate" rewrites punch times in UTC and splits night shifts

- **Where:** `attendance/service/attendance.service.ts` `recalculateEmployeeAttendance()`: `toTimeStr` uses `getUTCHours()`; punches are fetched with `getPunches({date})`, whose default window is `T00:00Z`–`T23:59Z` (`attendance.repository.ts` \~L515) and ignores the stored `workday`.
- **Steps (logic reproduced):** IST employee punches 09:00 and 18:00 IST; HR clicks Recalculate. Stored times become 03:30–12:30, early exit = 330 min. With a policy "early exit over 120 min = half day" the day becomes **half\_day**. Night shift 22:00–06:00 IST: the 06:00 out punch is outside the UTC window, so the day becomes incomplete.
- **Expected:** times in the company/shift timezone; punches selected by `workday`.
- **Impact:** every recalculation in a non-UTC company corrupts the day; HR sees 03:30 check-ins.
- **Fix:** select punches by `workday`; format with `formatTimeInTimezone(date, resolvedTz)` already in `attendanceWorkday.service.ts`.
- **Acceptance:** recalculating an IST 09:00–18:00 day leaves the record unchanged; a 22:00–06:00 night shift recalculates as present.

### C3 · HR corrections and approved regularizations are lost on the next recalculation

- **Where:** `attendance.service.ts` `manualCorrection()` calls `recordPunch()` without `punchDate` or `workday`, so the audit punch is stamped with today's time. `recalculateEmployeeAttendance()` then rebuilds status from punches and does not check `isRegularized`. `attendanceRegularization.service.ts` `applyAdjustmentToAttendance()` writes no punches at all.
- **Steps:** correct 10 Nov from absent to present (09:00–18:00) on 20 Nov; later recalculate 10 Nov.
- **Expected:** the correction stays.
- **Actual (by code):** no punches exist for 10 Nov, so the day returns to absent; meanwhile 20 Nov has two stray manual punches.
- **Fix:** skip or lock regularized/corrected days in recalculation (or replay the adjustment ledger after punches); pass the corrected timestamp and `workday` to `recordPunch`.
- **Acceptance:** a corrected day survives recalculation and bulk recalculation; punch log shows the corrected time on the corrected date.

### C4 · Line managers can change company-wide attendance outcomes

- **Where:** `attendance/routes/attendance.routes.ts` L18–21 guards every write with only `hrms.attendance.regularize`, which the system `manager` role holds (`platform/access/catalog/accessCatalog.ts`, `role_sys_manager`). No controller adds a scope or role check.
- **What a manager can do, for any employee in the company:** `POST /manual-correction` (allowed by default: `attendanceManualEntry.service.ts` default `allowedRoles` includes `reporting_manager`; `approvalMode` is stored but never read), `POST/PUT /overtime/policies`, `POST/PUT /comp-off/policies`, `POST /overtime/settlements/:id/reverse`, `POST /daily-log/bulk-finalize`, `POST /monthly-summary/bulk`, `mark-reviewed`, `reopen`.
- **Daily log scope:** `getDailyLog` filters by tenant and company only; a manager sees every employee.
- **Expected:** managers act only on their reporting line; policies need HR/settings permission; manual entry follows `approvalMode`.
- **Fix:** split permissions (`hrms.attendance.correct`, `hrms.attendance.policy_manage`, `hrms.attendance.payroll_close`); add a team-scope filter for managers; route manual entry through approval when `approvalMode = approval_required`.
- **Acceptance:** a manager gets 403 on policy routes and on employees outside their team; manual entry creates a pending request when approval is required.

### C5 · One manager can complete a two-stage regularization alone

- **Where:** `attendance/service/attendanceRegularization.service.ts` `reviewRequest()` L724+. Stage 1 moves the request to `hr_queue`; stage 2 has no check that the actor is HR, or differs from the stage-1 approver. Stage 1 does not check the actor is the employee's reporting manager. Reject and cancel have no scope check either.
- **Steps:** company uses `manager_then_hr`. Manager approves (stage 1), then calls the same endpoint again (stage 2).
- **Expected:** stage 2 refused unless actor holds an HR permission and is not the stage-1 approver.
- **Fix:** store `stage1ApproverUserId`; require an HR permission for `hr_queue`; verify stage-1 actor = reporting manager's user.
- **Acceptance:** same-user second approval returns 403; a test covers it.

### C6 · Separated employees keep admin access; disabled memberships come back

- **Where:** `employee-administration/service/employeeAction.service.ts` `applyAction()` changes only the employee row. `platform/access/service/accessResolver.service.ts` grants roles from the membership, not employment status. `employees/service/employeeUserBridge.service.ts` `syncAllUnlinkedEmployees()` runs at every API start (`main.ts`), re-activates any non-active membership, ignores the `autoProvisionUser` setting, includes `resigned` staff, and sets the fixed password `Password@1234` where password login is enabled (review/UAT environments).
- **Impact:** a terminated HR manager can still approve and export data; an admin's "disable" is undone by the next deploy.
- **Fix:** on separation apply, deactivate the membership (or strip HRMS roles) on the last working day; make the sync respect the setting and never re-activate; remove the fixed password and send an invitation instead.
- **Acceptance:** after a termination is applied, that user gets 403 on HRMS; restarting the API does not re-activate a disabled membership.

### C7 · Monthly summary counts public holidays as absent and ignores policy thresholds

- **Where:** `attendance/service/attendanceMonthlySummaryEngine.service.ts`. A day is a holiday only if a daily row exists with `status = 'holiday'`; no holiday calendar is read. Daily rows are created only by punches, corrections, OD or recalculation. Present/half-day uses fixed `480`/`240` minutes; scheduled minutes are fixed at 480; working days come from the legacy `employee_work_schedules`, not the shift assigned on the Shifts page.
- **Steps:** 25 Dec (Friday) is in the holiday calendar; nobody punches or recalculates; open December summary.
- **Expected:** holiday. **Actual (by code):** absent.
- **Fix:** read the holiday calendar and the resolved shift in the engine; reuse the daily engine's classification instead of re-deriving it.
- **Acceptance:** a month with one weekday holiday and no punches shows 1 holiday, 0 absent; a 9-hour shift uses its own full-day bar.

## High findings

Sixteen issues cause wrong results in normal use or block a standard HR process. "Executed" means run against the real calculation code; scenario numbers refer to the Scenario test results section.

| ID  | Finding                                                               | Evidence                                                                                                                                                                                                                                                                                                                         | Fix and acceptance                                                                                                                              |
| --- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | Half-day leave wipes out the worked half                              | `attendance/service/shiftSchedule.provider.ts` `isEmployeeOnApprovedLeave()` returns true for any approved leave and ignores `session` (first/second half). The engine then returns `on_leave`, 0 minutes, even with punches (executed, S16)                                                                                     | Return the leave portion; classify as half leave + half present. Accept: first-half leave + 14:00–18:00 punches = 0.5 leave, 0.5 present        |
| H2  | Night and mixed shifts cannot both work                               | One company-wide `dayBoundaryTime` decides the workday for check-in and check-out (`attendanceWorkday.service.ts`, `ess.service.ts` `checkIn/checkOut`). With the default 00:00 a 22:00–06:00 worker gets "Cannot check out before checking in today". A 22:00–06:00 shift and a 06:00–14:00 shift need contradictory boundaries | Resolve the workday from the employee's shift (open punch within shift window + tolerance). Accept: both shifts punch correctly on the same day |
| H3  | Only one check-in and one check-out per day                           | `recordCheckOut()` throws "Check out already recorded for today"; a second check-in conflicts. Field staff or split shifts cannot record in-out-in-out                                                                                                                                                                           | Store sessions; total worked = sum of sessions. Accept: two sessions 09–13 and 14–18 = 8 h                                                      |
| H4  | 1 hour of work counts as a half day by default                        | `calculate()`: below the half-day bar with no `insufficientHoursAction`, `workedHours >= 1.0` gives `half_day` (executed, S5)                                                                                                                                                                                                    | Default to absent or to an exception for HR review. Accept: 09:00–10:00 = absent under default policy                                           |
| H5  | Night shift with "percentage of shift" mode marks 2.5 h as present    | Percentage branch uses `endMinutes - startMinutes` without overnight handling, clamps to 1 h (executed, S12)                                                                                                                                                                                                                     | Reuse `shiftGrossMinutes`. Accept: 22:00–00:30 on a 22–06 shift = half day or absent                                                            |
| H6  | Approved regularizations use the wrong policy and trust claimed hours | `applyAdjustmentToAttendance()` calls `getEffectivePolicy(tenantId, companyId, reg.employeeId)`; the third argument is the date, so employee/department overrides are skipped. Leave and holidays are forced to false. `claimedHours` from the employee replaces calculated minutes. Four writes run without a transaction       | Pass `(tenant, company, workday, employeeId)`; cap claimed hours to punch evidence; wrap in a transaction                                       |
| H7  | Shift settings are partly ignored                                     | Shift `graceMinutes` is built into the schedule but `calculate()` reads only policy grace. Break deduction is capped at 60 min (`Math.min(breakMinutes, 60)`): a 90-min-break shift credits 480 min instead of 450 (executed, S14). The "actual" break method uses scheduled lunch, not break punches                            | Read grace and full break from the shift; use recorded breaks for "actual"                                                                      |
| H8  | Day-shift checkout after midnight is an "early exit" of 17 hours      | Non-overnight branch compares 01:00 with 18:00 (executed, S18: early 1,020 min while worked 900)                                                                                                                                                                                                                                 | Treat checkout after midnight as next-day time when check-in exists                                                                             |
| H9  | No real promotion                                                     | `employees` has no grade or job-level column (`db/schema.ts` L629+); Job Levels & Grades masters are unused by people. Action types (`employeeAction.types.ts`) have no `promotion`; the Promotions page lists `designation_change`                                                                                              | Add `gradeId`, `jobLevelId` and a `promotion` action (designation + grade + level, effective date)                                              |
| H10 | Lifecycle actions have no approval and no scheduled apply             | Action statuses are `pending/applied/cancelled`; the same user can create and apply. `applyAction()` refuses before the effective date and nothing applies it later. Clearance items do not block applying a separation                                                                                                          | Add submit → approve; a daily job applies due actions; require clearance complete or waived                                                     |
| H11 | Edit Profile bypasses the lifecycle                                   | `PATCH /hrms/employees/:id` accepts department, designation, location, reporting manager, status (including resigned/terminated) and joining date (`employee.schema.ts` `validateUpdateEmployee`). No effective date, notice check or clearance                                                                                  | Make these fields read-only on PATCH; route through Employee Actions                                                                            |
| H12 | Managers can read every employee's profile                            | Manager role holds `hrms.employees.view`; `/employees/:id/profile` returns personal, family, nominee, emergency contact and masked bank data for any employee                                                                                                                                                                    | Team scope for managers; personal sections need an HR permission                                                                                |
| H13 | New joiners may never activate                                        | `activateDueEmployees()` runs only inside `listEmployees()`, throttled per process, using the UTC date. Until it runs, `pending_activation` employees cannot punch                                                                                                                                                               | Daily job at company-local midnight                                                                                                             |
| H14 | Settings reads expose security data to every manager                  | `/hrms/attendance/settings/*` reads accept `hrms.attendance.view` (routes L493–499): IP allowlists, geofences, device IPs, settings audit with client IPs                                                                                                                                                                        | Require `hrms.settings.view`                                                                                                                    |
| H15 | Payroll period reopens too easily                                     | `unlockPeriod()` needs a 5-character reason and `hrms.settings.manage`; repository sets `open` even after a handover batch                                                                                                                                                                                                       | Separate permission; block if handover transferred; version the batch                                                                           |
| H16 | HR forms ask for internal employee IDs                                | OD and regularization "New request" forms are free-text "Employee ID" inputs; the OD form defaults to `emp_demo_01` (`AttendanceOnDutyPage.tsx` L206, L1662)                                                                                                                                                                     | Employee search picker, no default                                                                                                              |

## Medium, Low and Enhancement findings

These do not stop a pilot but will produce HR tickets or mistrust in the numbers.

| ID  | Severity    | Finding                                            | Evidence                                                                                                                                                                                  |
| --- | ----------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | Medium      | Silent policy fallback                             | `attendancePolicy.service.ts` `getEffectivePolicy()` returns a hard-coded policy on any error; `resolveEffectivePolicy()` still inserts a company policy when none exists (on read)       |
| M2  | Medium      | Shift edits split across two screens               | Attendance Settings → Shifts writes the JSON list and `hrms_shifts` in two statements; the Shifts page writes `hrms_shifts` only; monthly summary reads neither                           |
| M3  | Medium      | Manual correction defaults are risky               | `manualCorrection()`: incomplete becomes `present`; a half-day entry rewrites 18:00 checkout to 13:00 only when times are exactly 09:00/18:00                                             |
| M4  | Medium      | Approved leave does not refresh past daily records | Leave approval never triggers attendance recalculation (`leave.service.ts` note at L204); a finalized "absent" stays until HR recalculates                                                |
| M5  | Medium      | OD credit ignores the shift                        | `evaluateOnDutyAttendance()` credits fixed 480/240 minutes                                                                                                                                |
| M6  | Medium      | Overtime page shows invented cost                  | `AttendanceOvertimePage.tsx` L417–433 computes "Estimated cost" at a fixed ₹350/hour for everyone                                                                                         |
| M7  | Medium      | Attendance UI shows actions to everyone            | 0 permission checks across the 10 attendance pages; buttons appear and fail with 403 (or succeed, see C4)                                                                                 |
| M8  | Medium      | Reporting-line cycles allowed                      | `updateEmployee()` blocks self-reporting only; A→B→A passes, which breaks approval routing                                                                                                |
| M9  | Medium      | Jobs run on every API instance                     | `main.ts` starts 6 sweeps with `setInterval`, no lock; leave sweeps not stopped on shutdown                                                                                               |
| M10 | Medium      | Two employment-type models                         | `employees.employment_type` enum vs `workforce_employment_types` table (unchanged since 31 Oct)                                                                                           |
| M11 | Medium      | Wrong "today" before 05:30 IST                     | Daily Log controller defaults `date` to `new Date().toISOString().slice(0,10)`                                                                                                            |
| M12 | Medium      | Plan entitlements not enforced per module          | `requireModuleEntitlement` unused in the routers reviewed                                                                                                                                 |
| L1  | Low         | Placeholder pages in the main menu                 | Dashboard (the default HRMS landing page), Payroll, Performance and Learning render `ModulePlaceholder`, which says records "will appear here once configured", implying a working module |
| L2  | Low         | Dead code                                          | `attendanceController.reviewRegularization` and `attendanceService.reviewRegularization` are not routed                                                                                   |
| L3  | Low         | Localhost always allowed by CORS                   | `createApp.ts` adds `http://localhost:5173/3000` to the allow-list in every environment                                                                                                   |
| L4  | Low         | Stale docs                                         | `apps/api/src/applications/hrms/README.md` still lists Attendance and Leave as planned; root README says no HRMS module exists                                                            |
| E1  | Enhancement | Effective-dated job history                        | One `employee_job_history` row per change (dept, designation, grade, location, manager, from/to dates) for reports "as of" any date                                                       |
| E2  | Enhancement | Statutory identifiers                              | No PAN, UAN, ESIC or Aadhaar-reference fields; needed before payroll (validate separately per jurisdiction)                                                                               |
| E3  | Enhancement | Inter-company transfer                             | Transfers change `locationId` only; moving an employee to another company in the same tenant is not supported                                                                             |
| E4  | Enhancement | Probation automation                               | Probation end date is set at activation; no reminder or due-confirmation queue job found (UI queue exists)                                                                                |

## Scenario test results

27 cases were run; 11 gave a result an HR manager would call wrong. Setup: the unmodified `attendanceCalculation.service.ts`, Wednesday 25 Nov 2026, general shift 09:00–18:00 (60 min break), night shift 22:00–06:00, policy grace 15 min, half day 4 h, full day 8 h, missing punch = flag exception. S24–S27 reproduce the recalculation path's time conversion and UTC day window, without a database.

| #   | Case                                      | Result from code              | HR expectation                                | Verdict    |
| --- | ----------------------------------------- | ----------------------------- | --------------------------------------------- | ---------- |
| S1  | 09:00–18:00                               | present, 480 min              | present                                       | OK         |
| S2  | 09:20–18:00                               | half\_day, late 20            | present + late mark                           | Wrong (C1) |
| S3  | 09:14–18:00                               | present                       | present                                       | OK         |
| S4  | 09:00–17:00                               | half\_day, early 60           | depends on policy; often present + early mark | Review     |
| S5  | 09:00–10:00                               | half\_day                     | absent or exception                           | Wrong (H4) |
| S6  | 09:00–12:55                               | half\_day                     | absent (under 4 h)                            | Wrong (H4) |
| S7  | 09:00–14:00                               | half\_day, 240 min            | half day                                      | OK         |
| S8  | 09:00, no out                             | incomplete, pending review    | exception for HR                              | OK         |
| S9  | Night 22:00–06:00                         | present, 420 min              | present                                       | OK         |
| S10 | Night 00:30–06:00                         | half\_day, late 150           | half day                                      | OK         |
| S11 | Night 22:00–03:00                         | half\_day, early 180          | half day                                      | OK         |
| S12 | Night, % of shift mode, 22:00–00:30       | present, 150 min              | half day or absent                            | Wrong (H5) |
| S13 | Day, % of shift mode, 09:00–12:00         | half\_day                     | half day                                      | OK         |
| S14 | 90-min break shift, 09:00–18:00           | 480 min credited              | 450 min                                       | Wrong (H7) |
| S15 | Holiday flag, worked 09:00–18:00          | present                       | worked-on-holiday (comp-off/OT)               | Review     |
| S16 | Approved leave, worked full day           | on\_leave, 0 min              | flag conflict; half-day leave must split      | Wrong (H1) |
| S17 | 09:00–23:59                               | present, 839 min              | present + overtime                            | OK         |
| S18 | 09:00 in, 01:00 next day out              | present, early exit 1,020 min | present + overtime                            | Wrong (H8) |
| S19 | Saturday, no punches                      | weekly\_off                   | weekly off                                    | OK         |
| S20 | 09:20–18:00, full day 8.5 h               | half\_day                     | half day (bar clamped to 8 h)                 | OK         |
| S21 | 09:15–18:00                               | present                       | present                                       | OK         |
| S22 | 09:16–18:00                               | half\_day                     | present + late mark                           | Wrong (C1) |
| S23 | 09:16–18:30 (stayed back)                 | present                       | present                                       | OK         |
| S24 | IST 09:00–18:00, live punch path          | present                       | present                                       | OK         |
| S25 | Same day after Recalculate                | stored 03:30–12:30, early 330 | unchanged                                     | Wrong (C2) |
| S26 | S25 with "early exit >120 min = half day" | half\_day                     | present                                       | Wrong (C2) |
| S27 | Night shift recalculation window          | out punch excluded            | both punches included                         | Wrong (C2) |

Not executed because they need a running database: leave synchronisation end to end, transfer and promotion with effective dates, resignation through exit, monthly report generation, concurrent punches, and unauthorized-access calls. Their status comes from code tracing only.

## B. Feature-by-feature review

Twenty-one screens and features were reviewed; 7 are rated Medium or Low, 14 need High or Critical fixes first. Priority uses the severity scale above.

| Module · screen                           | What exists                                                                                     | What is good                                                                                                      | What is missing or wrong                                                                | Priority |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------- |
| Workforce · Employees directory & profile | List, filters, KPI cards, profile sections (personal, family, nominees, bank, skills, schedule) | Server-side validation of department/designation/location; audit log with before/after values; bank number masked | Managers see all profiles (H12); job fields editable directly (H11); no grade/level     | High     |
| Workforce · Registration & import         | Form-driven registration, Excel import with history, numbering                                  | Number reservation now uses `SELECT … FOR UPDATE` (race fixed)                                                    | Activation only on directory load (H13); import service not reviewed (coverage)         | High     |
| Workforce · Transfers                     | Employee Actions filtered to `location_transfer`                                                | Effective date, stale-data check, versioning, transaction, history                                                | No approval, no auto-apply (H10); location only, no company/department bundle           | High     |
| Workforce · Promotions                    | Employee Actions filtered to designation change                                                 | Same action engine                                                                                                | No grade, level or pay change (H9)                                                      | High     |
| Workforce · Probation & confirmation      | `confirm_employee`, `extend_probation` actions, probation queue                                 | Probation end date from policy                                                                                    | No reminders or due list job (E4)                                                       | Medium   |
| Workforce · Offboarding & clearance       | Resignation/termination actions, clearance checklist from templates, notice-period check        | Notice period enforced from Offboarding policy                                                                    | Clearance does not block exit; access not revoked (C6)                                  | Critical |
| Workforce · Records/Documents             | Document list and upload                                                                        | Separate `hrms.documents.*` permissions                                                                           | Not deeply tested                                                                       | Low      |
| Workforce · Overview                      | Analytics dashboard                                                                             | Real data only (demo arrays empty)                                                                                | 2,857-line page                                                                         | Low      |
| Shifts                                    | Shift master + employee/department/location assignments with dates                              | Effective-dated assignments, clear precedence                                                                     | Grace/break ignored (H7); duplicated in Settings (M2); not used by monthly summary (C7) | High     |
| Attendance · Overview                     | KPIs, trends, action queue, readiness                                                           | Useful HR landing                                                                                                 | Default dates in UTC (M11)                                                              | Medium   |
| Attendance · Daily log                    | Filters, detail, recalculate, bulk finalize, manual correction                                  | Payroll-lock checks before writes                                                                                 | C2, C3, C4                                                                              | Critical |
| Attendance · Punch logs                   | Raw punches, investigation, retry                                                               | Duplicate punch flag within 60 s                                                                                  | Manual corrections stamped with wrong time (C3)                                         | High     |
| Attendance · Regularization               | Eligibility, multi-stage approval, clarification, bulk                                          | Self-approval blocked; lock re-checked at approval; adjustment ledger                                             | C5, H6, free-text employee ID (H16)                                                     | Critical |
| Attendance · On-duty                      | Request, review, bulk, credit rules                                                             | Clear workflow states                                                                                             | Fixed 480/240 credit (M5); demo default ID (H16)                                        | Medium   |
| Attendance · Overtime                     | Requests, settlement, policies                                                                  | Rounding, caps, overlap checks well built                                                                         | Managers edit policies (C4); fake cost (M6)                                             | High     |
| Attendance · Comp-off                     | Entitlements, requests, expiry, conversion from OT                                              | Expiry job, reversal                                                                                              | Policy edits by managers (C4)                                                           | High     |
| Attendance · Exceptions                   | Queue, assign, severity, resolve                                                                | Exceptions feed readiness                                                                                         | Scope by team missing (C4)                                                              | Medium   |
| Attendance · Monthly summary & close      | Review states, bulk actions, PDF, readiness                                                     | Review workflow, history timeline                                                                                 | C7; managers can mark reviewed (C4)                                                     | Critical |
| Attendance · Payroll locking              | Period lock/unlock, auto-lock, handover batches                                                 | Locks honoured by leave and attendance writes                                                                     | Easy unlock (H15)                                                                       | High     |
| Attendance · Reports                      | Registry, preview, export, saved reports, history                                               | Separate report/export/audit permissions                                                                          | Outputs inherit C2/C7 errors                                                            | Medium   |
| ESS · Attendance                          | Check-in/out, breaks, regularization requests                                                   | Workday from company timezone and boundary                                                                        | Single session per day (H3); night shift (H2)                                           | High     |

## Status of the 31 Oct settings audit

Of the 15 items re-checked, 4 are fixed, 4 partly fixed and 7 still open. Items not listed were not re-checked.

| Item                                               | Status now        | Evidence                                                                                                |
| -------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------- |
| X1 Managers can rewrite policy via legacy PUT      | Fixed             | `PUT /hrms/attendance/policies` now needs `hrms.settings.manage` (routes L486–490)                      |
| W1 Duplicate employee IDs under concurrency        | Fixed             | `getNextSequenceAndIncrement()` uses `SELECT … FOR UPDATE`                                              |
| A3 Published policies editable in place            | Fixed             | `updatePolicy()` refuses published and archived policies                                                |
| W2 Silent `EMP-` fallback numbering                | Fixed (not found) | No fallback in the current create path                                                                  |
| X5 Holidays ignored by attendance                  | Partly            | Daily engine reads the holiday calendar (`attendanceHoliday.service.ts`); monthly summary does not (C7) |
| A1 Policy inserted on every recalculation          | Partly            | Inserts once, effective from tracking start; still writes on read and falls back silently (M1)          |
| A4 Shifts in a JSON blob                           | Partly            | `hrms_shifts` + dated assignments added; JSON list still dual-written (M2)                              |
| W4 Workforce policies have no consumer             | Partly            | Notice period, default probation days and clearance templates now used; lifecycle policy not checked    |
| X2 Settings reads open to managers                 | Open              | H14                                                                                                     |
| X3 Over-broad workforce settings writes            | Open              | Writes accept `organization.designations.manage`                                                        |
| X4 Two employment-type models                      | Open              | M10                                                                                                     |
| X8 In-process jobs                                 | Open              | M9                                                                                                      |
| A8 Device "Test Ping" can probe internal hosts     | Open              | `attendanceDeviceProbe.ts` L23 still blocks only `0.0.0.0`, `169.254.*` and the metadata host           |
| A9 Easy payroll unlock                             | Open              | H15                                                                                                     |
| A10 Settings writes need two unrelated permissions | Open              | Router-level `regularize` guard still runs before the settings guard                                    |

## E. Improvement roadmap

Fix the attendance numbers and the permission model before anything new; most Phase 1 items are small, contained diffs.

**1. Must fix immediately (before any payroll month)**

1. Recalculation: select punches by `workday`, format in company/shift timezone (C2).
2. Protect corrected and regularized days from recalculation; record correction punches at the corrected time (C3).
3. Remove the late-arrival full-day cliff, or make it an explicit opt-in (C1).
4. Split attendance permissions; scope managers to their team; enforce `approvalMode` for manual entry (C4).
5. Two-stage regularization: HR-only stage 2, different approver from stage 1 (C5).
6. On separation: revoke membership/roles; stop the startup sync from re-activating or setting a fixed password (C6).
7. Monthly summary: read holidays and the resolved shift; reuse daily classification (C7).

**2. Important improvements (next 4–6 weeks)**

1. Half-day leave split, night-shift workday by shift, multiple sessions per day (H1–H3).
2. Calculation defaults and edge cases: under-threshold hours, percentage mode overnight, shift grace and full break, post-midnight checkout (H4, H5, H7, H8).
3. Regularization apply: correct policy call, transaction, cap claimed hours (H6).
4. Lifecycle: approval step, daily auto-apply job, clearance gate, lock job fields on PATCH (H10, H11).
5. Privacy and settings: manager profile scope, settings-read permission, unlock guard, device-probe filter (H12, H14, H15, A8).
6. Employee picker in OD/regularization forms; remove demo default ID and the fixed ₹350 cost (H16, M6).

**3. Enterprise enhancements**

1. Promotions with grade, job level and pay fields (H9).
2. One shift store; retire the JSON list and legacy schedules (M2).
3. Effective-dated job history (E1); employment type as a master table (M10).
4. Background jobs moved to the worker runner with a database lease (M9).
5. Permission-aware attendance UI (M7); apply `requireModuleEntitlement` (M12).

**4. Future roadmap**

1. Inter-company transfer (E3); probation reminders and auto-confirm (E4).
2. Statutory identifiers and payroll integration after jurisdiction review (E2).
3. Split `schema.ts` and `attendance.repository.ts` by domain; replace the route ternary with a route table.

Per AGENTS.md, each item above should be one branch and one PR into `develop`. Nothing will be implemented until you approve.

## Coverage checklist

All backend Attendance, Shifts, Employees, Employee Actions and Workforce-settings route files were read; UI coverage is partial.

| Area                                                                | Reviewed                                                                                                                 | Not reviewed or not verified                                                                    |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Attendance API (routes, 9 controllers, 33 services, repositories)   | Routes in full; calculation, check-in/out, recalculation, manual correction, regularization and monthly engine in detail | Comp-off, on-duty, exceptions and report internals skimmed only                                 |
| Attendance calculation                                              | Executed (27 cases)                                                                                                      | Overtime engine not executed                                                                    |
| Shifts API                                                          | Yes                                                                                                                      | —                                                                                               |
| Employees, Employee Actions, Documents API                          | Yes                                                                                                                      | Bulk import service (folder too deep to copy)                                                   |
| Workforce settings API                                              | Routes, service, repository                                                                                              | Lifecycle policy consumers                                                                      |
| Access, auth, tenant isolation                                      | Middleware, resolver, catalog, system roles                                                                              | Custom role editor UI                                                                           |
| Frontend HRMS routes, navigation, attendance pages, workforce pages | Yes                                                                                                                      | Settings tabs under `settings/attendance/tabs` and `settings/workforce/tabs` (too deep to copy) |
| Responsive layout, accessibility, loading/empty/error states        | Not tested                                                                                                               | Needs the app running in a browser                                                              |
| Concurrency, duplicate submissions, live API authorization          | Code-traced only                                                                                                         | Needs a database and running API                                                                |
| Repo test suites (about 90 backend files)                           | Not run                                                                                                                  | Run `npm run test` in CI to confirm current pass state                                          |

Next step to close the gaps: give access to a running UAT build (or move the deep folders up a level) and I can test the settings tabs and the end-to-end HR scenarios in a browser.
