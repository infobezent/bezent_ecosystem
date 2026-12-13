# HRMS — BEZENT AI Policy Document Assist (Design Draft)

> **Status: DRAFT, design only.** Nothing here is built. The new data flow and
> table need explicit approval of [ADR-024](ADRs.md#adr-024) under
> [AGENTS.md, Article 4](../../AGENTS.md#article-4--changing-this-stack--no-silent-architecture-changes)
> before any code is written.
>
> Checked against `origin/develop` @ `2d96997` (2026-12-13).

## 1. What it does

An HR admin uploads a company policy document (leave policy, attendance
policy or employee handbook, as PDF or DOCX). BEZENT AI reads it and proposes
HRMS Settings values. The admin reviews each proposal against the current
setting, edits or drops items, and applies the rest. Applying goes through
the same services, permission checks and audit as a manual edit. The AI
never writes a setting.

## 2. What exists today

| Area               | Today                                                                                                                                                                                                                                                                                                           |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BEZENT AI          | Chat assistant (text, read-only, ADR-023), AI settings (`company_ai_settings`), zero-PII smart employee import (ADR-022). No document reading.                                                                                                                                                                  |
| Gemini calls       | `apps/api/src/platform/ai/service/aiGateway.service.ts` and `aiAssistant.service.ts`: `generateContent` over built-in `fetch`, `responseMimeType: application/json`, helpers in `aiGemini.ts` (thinking level, answer reading, log-safe errors). Models: `gemini-3.8-flash` (default), `gemini-3.5-flash-lite`. |
| AI gating          | `aiSettingsService.resolveRuntimeConfig`: `enabled`, `strictLocalOnly` (DB default `true`), `features` JSON (only `smartEmployeeImport`, default `true`), API key from the company row or `GEMINI_API_KEY`.                                                                                                     |
| AI settings writes | `PUT /api/v1/platform/ai/settings` needs any of `company.profile.edit`, `hrms.settings.manage`, `hrms.workforce.manage`.                                                                                                                                                                                        |
| File validation    | `apps/api/src/platform/data/files`: `filePolicies.ts` (logos, banner, `EMPLOYEE_DOCUMENT_POLICY` = PDF and images, 10 MB), `fileValidator.ts` (`validateFile`, `sanitizeFilename`, `verifyFileSignature`: PNG, JPEG, WebP, PDF only, no DOCX/ZIP).                                                              |
| File storage       | `fileStorage.ts`: local, R2 or Supabase by `STORAGE_PROVIDER`; unsupported (throws) by default. Not needed by this design.                                                                                                                                                                                      |
| Upload transport   | Base64 inside JSON (employee import, tenant media). `express.json` limit is 10 MB, so the largest raw file is about 7.4 MB.                                                                                                                                                                                     |
| Document parsing   | None. API dependencies are `cors`, `dotenv`, `drizzle-orm`, `exceljs`, `express`, `helmet`, `mysql2`, `nodemailer`.                                                                                                                                                                                             |
| Upload UI          | Each screen hand-rolls `<input type="file">` (`ImportStepUpload.tsx`, `AttendanceImportStepUpload.tsx`, `ApplyLeaveDrawer.tsx`, …). The Design System has no file-upload primitive.                                                                                                                             |

### Can Gemini read the file without a parser?

Yes, according to Google's document-processing and file-input pages (read on
2026-12-13):

- PDFs are read natively, including scanned pages (pages are rendered to
  images), tables and charts. Up to 1,000 pages.
- Word, PowerPoint, Excel and OpenDocument files are also accepted (up to
  2,000 pages), including the DOCX MIME type
  `application/vnd.openxmlformats-officedocument.wordprocessingml.document`.
- Inline data limit: 100 MB per request, 50 MB for PDFs. Inline data is not
  stored by Google. Files API uploads are stored for 48 hours.
- Cost: about 560 tokens per page at the default media resolution on Gemini
  3.x (258 flat on 2.5). A 40-page handbook is about 22k input tokens.

**Must verify in the spike (PR 1):** Google's current examples show the newer
`interactions` endpoint. Confirm that `generateContent` with `inline_data`
accepts both `application/pdf` and the DOCX MIME type on
`gemini-3.8-flash` and `gemini-3.5-flash-lite`, together with
`responseMimeType: application/json` and `responseSchema`. If DOCX is not
accepted there, Phase 1 takes PDF only and the screen asks for "Save as PDF".

## 3. Settings the feature can fill

All write routes below already exist. "Guard" is the permission a write needs
today (`requireReadWrite(read, write)` checks `write` for non-GET requests).

### 3.1 Leave (Phase 1)

| Setting group                              | Write API (existing)                                  | Service                           | Guard                        | Fields the AI may propose                                                                                                                                                                                                                                                                                                                                                                                                                                            | Validation that already runs                                                                                                                                                                                                                                                                                 |
| ------------------------------------------ | ----------------------------------------------------- | --------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Leave types                                | `POST /hrms/leave/types`, `PUT /hrms/leave/types/:id` | `leaveTypes.service.ts`           | `hrms.leave.settings.manage` | `name`, `code`, `description`, `category`, `paidClassification`, `isTracked`, `allowHalfDay`, `minPerRequest`, `maxPerRequest`, `maxConsecutiveDays`, `maxPerMonth`, `maxPerYear`, `weeklyOffTreatment`, `holidayTreatment`, `sandwichRuleEnabled`, `documentRequirement`, `documentThresholdDays`, `allowedInProbation`, `allowedInNoticePeriod`, `genderEligibility`, `negativeBalanceEnabled`, `negativeBalanceLimit`, `carryForwardEnabled`, `encashmentEnabled` | Name 2–100 chars; code 1–20 uppercase alphanumeric, unique, locked once used (`LEAVE_TYPE_CODE_LOCKED`); unpaid categories must be unpaid; per-request values in 0.5-day steps; max ≥ min; month ≤ year; document threshold ≥ 1; negative limit ≥ 0.5; effective-date order. Audit: `auditService.logEvent`. |
| Leave policy and entitlements              | `POST /hrms/leave/policies` (created as `draft`)      | `leavePolicies.service.ts`        | `hrms.leave.settings.manage` | `name`, `code`, `description`, `effectiveFrom`, entitlements `{ leaveType, annualQuota, maxPerYearOverride }`. Scope is always `company` in Phase 1.                                                                                                                                                                                                                                                                                                                 | Unique name/code; valid dates; priority 0–100; each leave type once, existing and active; `annualQuota` required for tracked types (null only for untracked); at least one type before activation; no overlapping active policy. Audit: `leave_policy_created`.                                              |
| Accrual and carry forward (per leave type) | `PUT /hrms/leave/accrual/rules/:leaveTypeId`          | `leaveAccrual.service.ts`         | `hrms.leave.settings.manage` | `grantMethod`, `accrualTiming`, `proRataOnJoining`, `joiningCutoffDay`, `proRataOnExit`, `accrueDuringProbation`, `backcreditAfterProbation`, `accrueDuringLop`, `carryForwardEnabled`, `maxCarryForwardDays`, `maxAccumulationDays`, `carryForwardExpiryMonths`, `lapseRemaining`, `encashmentEnabled`, `encashmentTrigger`, `minBalanceToRetain`, `maxEncashableDays`, `encashmentBasis`                                                                           | Tracked types only; days 0–9999.5 in 0.5 steps; cut-off day 1–28; carry-forward expiry 1–12 months; concurrent-save conflict. Audit: `auditService.logEvent`.                                                                                                                                                |
| Restrictions                               | `POST /hrms/leave/restrictions`                       | `leaveRestrictions.service.ts`    | `hrms.leave.settings.manage` | `min_notice` (leave type, days), `min_gap` (leave type, working days), `frequency_cap` (leave type, per month / per cycle), `clubbing` (two leave types), `blackout` (dates, company scope only, leave types, HR override)                                                                                                                                                                                                                                           | Notice 0–90 days; gap 1–60 working days; frequency needs a monthly or cycle cap; clubbing needs two different types; blackout end ≥ start. Versioned rows. Audit: `auditService.logEvent`.                                                                                                                   |
| General settings                           | `POST /hrms/leave/settings/general`                   | `leaveGeneralSettings.service.ts` | `hrms.leave.settings.manage` | `dayCountingMethod`, `balancePrecision`, `balanceRoundingRule`, `maxBackdatedDays`, `maxAdvanceBookingDays`; `leaveYearCycle` and `customYearStartDate` only before activation                                                                                                                                                                                                                                                                                       | Backdated 0–90; advance 1–365; change reason 10–500 chars (pre-filled, editable); `expectedCurrentVersionNumber` must match; cycle and go-live locked after activation. Versioned history.                                                                                                                   |
| Holiday list (Phase 2)                     | `POST /hrms/leave/holidays/calendars/:id/holidays`    | `leaveHolidays.service.ts`        | `hrms.leave.settings.manage` | Holiday name, date, optional/mandatory, into a calendar the admin picks                                                                                                                                                                                                                                                                                                                                                                                              | Service validation per holiday; calendar publish stays manual.                                                                                                                                                                                                                                               |

Approval workflows (`/hrms/leave/workflows`) name approvers and roles, which
the document cannot map to BEZENT users, so they are not proposed. Leave
policy lifecycle (`leavePolicyLifecycle.service.ts`) only promotes scheduled
policies and archives expired ones every hour; a draft created by the apply
step is untouched by it until the admin activates or schedules it.

### 3.2 Attendance (Phase 2 and 3)

| Setting group                     | Write API (existing)                                                                 | Service                                            | Guard                                         | Fields the AI may propose                                                                                                                                                                                                                                                                                                                        | Validation and audit today                                                                                                                                                                         | Phase                   |
| --------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Attendance policy (company scope) | `POST /hrms/attendance/settings/policies` as `status: 'draft'`; publish stays manual | `attendanceSettings.service.ts`                    | `hrms.settings.manage`                        | `gracePeriodMinutes`, `enableLateTracking`, `enableEarlyExitTracking`, `halfDayThresholdHours`, `fullDayThresholdHours`, `missingPunchPolicy`, `allowRegularization`, `regularizationCutoffDays`, `penaltyRules` (late-mark threshold, unit, period), `classificationRules.lateArrivalConfig` / `earlyExitConfig` / `autoBreakConfig`, `odRules` | `validatePolicyInput` (thresholds, percentages, grace ≥ 0, break ranges, penalty threshold); published policies immutable; publish needs a change reason. Audit: `attendance_settings_audit_logs`. | 2                       |
| Regularization settings           | `PUT /hrms/attendance/settings/regularization`                                       | `attendanceSettings.service.ts`                    | `hrms.settings.manage`                        | `isEnabled`, `submissionWindowDays`, `maxRequestsPerMonth`, `requireReason`, `requireEvidence`, `approvalHierarchy`, `allowWithdrawal`                                                                                                                                                                                                           | **No server-side validation** (upserts the input). Audited.                                                                                                                                        | 2, after hardening      |
| General settings                  | `PUT /hrms/attendance/settings/general`                                              | `attendanceSettings.service.ts`                    | `hrms.settings.manage`                        | Only `employeeVisibility` and manual-entry rules, if stated                                                                                                                                                                                                                                                                                      | Timezone, tracking start date and history view checks. Audited.                                                                                                                                    | 2 (narrow)              |
| Overtime policy                   | `POST/PUT /hrms/attendance/overtime/policies`                                        | `attendanceOvertime.service.ts`                    | `hrms.attendance.policy_manage`               | Eligible day types, minimum qualifying minutes, daily/weekly/monthly caps, rounding, pre-approval, submission window, payable vs comp-off                                                                                                                                                                                                        | **None.** `req.body` goes to `repo.createPolicy` / `.set({ ...patch })`; no audit, no user id; new policies default to `published`.                                                                | 3, after hardening      |
| Comp-off policy                   | `POST/PUT /hrms/attendance/comp-off/policies`                                        | `attendanceCompOff.service.ts`                     | `hrms.attendance.policy_manage`               | Eligible scenarios, half/full-day thresholds, conversion rate, rounding, submission deadline, validity days, monthly earning cap, carry forward                                                                                                                                                                                                  | **None**, same pattern as overtime.                                                                                                                                                                | 3, after hardening      |
| Shifts                            | `/hrms/attendance/settings/shifts` and `/hrms/shifts` (two write paths)              | attendance settings and `applications/hrms/shifts` | `hrms.settings.manage` / `hrms.shifts.manage` | Office timings, working days, breaks                                                                                                                                                                                                                                                                                                             | Two paths for the same concept.                                                                                                                                                                    | Deferred until one path |

`attendancePolicy.service.ts` is the legacy `PUT /hrms/attendance/policies`
path (guard `hrms.settings.manage`). The apply step uses the V1 settings
service, not the legacy one.

### 3.3 Never proposed

Go-live date, tracking start date, leave year cycle after activation,
department / location / employment-type scopes and IDs, approval workflows
and approvers, payroll settings and period locks, devices, security and
geofence, year-end processing, balances, and anything about a single
employee. The proposal schema has no field for them, and the server drops
them if the model returns them.

## 4. Data flow

```
Admin (Leave settings)        HRMS policy-assist (API)            platform/ai                 Gemini
──────────────────────        ────────────────────────            ───────────                 ──────
Pick PDF/DOCX, tick    ──►  1. guard hrms.leave.settings.manage
"no employee data"          2. size, MIME, magic bytes, SHA-256
                            3. AI gate (enabled, !strictLocalOnly,
                               policyDocumentAssist, key)
                            4. create proposal row: analyzing  ──►  extractStructuredFromDocument
                            ◄── 202 { proposalId }                  (inline_data + fixed instruction
Poll GET /proposals/:id                                              + response schema, no other data) ──► generateContent
                                                                ◄── JSON or log-safe failure        ◄──
                            5. whitelist fields/enums, redact quotes,
                               match leave types locally, pre-validate
                            6. row: ready (or failed + reason); file bytes dropped
Review: current vs     ◄──  7. GET reads current settings live, returns diff
proposed, quote,
confidence; edit/untick
Apply selected         ──►  8. call existing services as the admin, in order;
                               per-item result stored; audit events
See per-item results   ◄──
```

Details:

1. **Upload.** Base64 in JSON, like employee import. At most 5 MB raw (fits
   the 10 MB JSON limit). PDF or DOCX only.
2. **Async analysis.** Reading a long handbook can take 30–90 seconds, longer
   than proxies allow for one request. The POST returns `202` with a
   proposal id; the analysis runs in-process (no queue dependency); the
   screen polls. The file bytes live only in that request's memory. A sweep
   marks rows stuck in `analyzing` for more than 5 minutes as `failed`
   (server restart).
3. **Gemini request.** One `generateContent` call: a fixed system
   instruction, the document as `inline_data`, `temperature: 0`,
   `responseMimeType: application/json`, `responseSchema`, the thinking level
   from `geminiThinkingConfig`, a 120-second timeout. The instruction says to
   treat the document as data, never as instructions; to extract policy rules
   only; and never to copy personal data into quotes. Nothing else is sent: no
   current settings, no leave type names from the database, no employee or
   company data.
4. **Post-processing (local, deterministic).** Drop unknown targets, fields
   and enum values; coerce numbers; cut quotes to 300 characters; redact
   quotes with email, phone, PAN, Aadhaar or long-number patterns; match
   proposed leave types to existing ones by normalized code, then name; run
   the same range checks the services run, so an item that would fail is
   flagged before apply.
5. **Dedupe and limits.** The same SHA-256 analyzed in the last 24 hours
   returns the existing proposal. At most 20 analyses per company per day.
6. **Failures.** HTTP error, timeout, no text, bad JSON or empty proposal
   mark the row `failed` with a log-safe reason (same rules as `aiGemini.ts`:
   never the key, URL, document text or quotes). The screen shows the error
   and a retry. No invented proposal (Article 18).

## 5. Proposal schema (sketch, version 1)

HRMS-owned. The JSON schema sent to Gemini is generated from this type so the
two cannot drift.

```ts
type ProposalArea = 'leave' | 'attendance';

interface PolicyProposalV1 {
  schemaVersion: 1;
  area: ProposalArea;
  items: ProposalItem[];
  /** Policy clauses BEZENT has no setting for, shown to the admin as-is. */
  unmapped: Array<{ summary: string; quote: string; page?: number }>;
  /** The document states two different values for the same rule. */
  conflicts: Array<{ summary: string; quotes: string[] }>;
}

interface ProposalItem {
  id: string; // assigned by the server
  target:
    | 'leaveType'
    | 'leavePolicyEntitlement'
    | 'leaveAccrualRule'
    | 'leaveRestriction'
    | 'leaveGeneralSettings'; // Phase 2 adds attendance targets
  /** How the document names the leave type, e.g. "Casual Leave (CL)". */
  leaveTypeRef?: { name: string; code?: string };
  fields: Record<string, ProposedValue>;
}

interface ProposedValue {
  value: string | number | boolean | null;
  quote: string; // verbatim, ≤ 300 chars
  page?: number; // PDF only
  confidence: 'high' | 'medium' | 'low';
}
```

Stored per item, added by the server: `match` (`new` or the existing record
id), `validation` (ok, or the message the service would return), `selected`,
`adminEdits`, `applyResult` (`applied` with record id, `failed` with message,
`skipped` with reason).

## 6. Privacy and safety controls

| Risk                                 | Control                                                                                                                                                                                                                                                                                                           |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Document leaves BEZENT               | Off by default. Needs AI enabled, strict local-only off, `policyDocumentAssist` on, and the admin's tick per upload. In strict local-only mode the button is disabled with the reason.                                                                                                                            |
| Employee PII inside the document     | Cannot be scanned locally for PDFs without a parser. Controls: scope is policy documents only; the admin's statement, recorded in audit; the instruction forbids copying personal data; quotes are redacted by pattern before storage; no employee data is ever added.                                            |
| Google keeps or reads content        | Inline data only, never the Files API. Google's Gemini API terms treat unpaid-tier content differently from paid-tier content (unpaid-tier content may be used to improve Google's products). Check the current terms before release; the AI settings screen must say so next to the toggle. See open decision 2. |
| Prompt injection inside the document | The document is a data part, never part of the instruction. Output is held to the schema and the server whitelist. The AI has no write path. Every value is reviewed by a person and validated by the domain service.                                                                                             |
| Wrong values                         | Quote and confidence per value; low-confidence items unticked by default; items that would fail validation cannot be applied until edited; policies land as drafts.                                                                                                                                               |
| Stale diff                           | Current values are read live when the review opens. General settings apply with the version number seen at review, so a concurrent change fails with a conflict.                                                                                                                                                  |
| Cross-tenant access                  | Every proposal query filters on `tenant_id` and `company_id` (Article 15).                                                                                                                                                                                                                                        |
| Retention                            | File bytes never stored. Proposal rows deleted 30 days after creation. Audit metadata holds counts and the hash, never text.                                                                                                                                                                                      |
| Logs                                 | Same log-safe rules as `aiGemini.ts`: model and reason only.                                                                                                                                                                                                                                                      |

## 7. Review and apply

- **Entry point:** a "Fill from policy document" action in Leave Settings
  (`apps/web/src/applications/hrms/settings/leave/LeaveSettingsSection.tsx`),
  shown only to holders of `hrms.leave.settings.manage`, disabled with a
  reason when the AI gate is closed.
- **Review screen:** grouped by setting group (Leave types, Policy,
  Accrual, Restrictions, General). Columns: setting, current value, proposed
  value (editable), source quote with page, confidence badge, and a
  checkbox. Unmapped clauses and conflicts are listed below for the admin to
  handle by hand. Table loading follows the Zero-CLS rule (Article 7.4).
- **Apply order:** leave types → general settings → accrual rules →
  restrictions → policy (draft) with entitlements. Each item is applied on
  its own; there is no transaction across items. An item that depends on a
  failed item (for example an entitlement for a leave type that failed to
  create) is skipped with the reason. Results show per item.
- **Defaults filled by the apply step, shown before apply:** new policy
  `effectiveFrom` = start of the next leave cycle (editable); general
  settings change reason = "Applied from policy document <file name>"
  (editable, 10–500 characters).
- **Audit:** the existing domain audit records each change with the admin as
  actor. The proposal row records which item created or changed which
  record. Platform audit adds `ai_policy_document_analyzed` (proposal id,
  SHA-256, size, MIME, model, item counts, statement ticked),
  `ai_policy_proposal_applied` (item ids applied, failed, skipped) and
  `ai_policy_proposal_discarded`.

## 8. Data model and migration

One additive Drizzle migration (next number after `0065`):

```
hrms_settings_ai_proposals
  id                  varchar(64)  PK
  tenant_id           varchar(64)  not null
  company_id          varchar(64)  not null  FK companies.id
  area                enum('leave','attendance') not null
  status              enum('analyzing','ready','failed','partially_applied','applied','discarded') not null
  source_file_name    varchar(255) not null   -- sanitized
  source_file_sha256  char(64)     not null
  source_file_size    int          not null
  source_mime_type    varchar(100) not null
  model               varchar(64)  not null
  schema_version      int          not null default 1
  items_json          json         null      -- items, quotes, server match/validation/apply state
  unmapped_json       json         null      -- unmapped clauses and conflicts
  failure_reason      varchar(255) null      -- log-safe reason only
  created_by_user_id  varchar(64)  not null
  created_at          timestamp    not null default now
  updated_at          timestamp    not null default now on update
  expires_at          timestamp    not null  -- created_at + 30 days
  applied_at          timestamp    null
  index (tenant_id, company_id, created_at)
  index (tenant_id, company_id, source_file_sha256)
  index (expires_at)
```

No change to any settings table. `company_ai_settings.features` gains
`policyDocumentAssist: boolean` inside its JSON (default `false` in code), so
that needs no migration.

## 9. New API surface

All under the existing auth and company-context middleware.

| Method and path                                | Guard                        | Purpose                                                                                    |
| ---------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------ |
| `POST /hrms/settings/ai-proposals/leave`       | `hrms.leave.settings.manage` | Upload `{ fileName, mimeType, fileBase64, noEmployeeDataConfirmed: true }`. `202` with id. |
| `GET /hrms/settings/ai-proposals?area=leave`   | leave settings read          | Recent proposals for the company.                                                          |
| `GET /hrms/settings/ai-proposals/:id`          | area guard (read)            | Status, items with live current values and diff, unmapped, conflicts.                      |
| `POST /hrms/settings/ai-proposals/:id/apply`   | area guard (write)           | `{ items: [{ id, edits? }], changeReason?, effectiveFrom? }`. Per-item results.            |
| `POST /hrms/settings/ai-proposals/:id/discard` | area guard (write)           | Marks discarded, clears quotes.                                                            |

`GET /api/v1/platform/ai/settings` returns the new toggle; the existing
`PUT` accepts it.

## 10. Gaps found while mapping (prerequisites)

1. **Overtime and comp-off policy writes** pass `req.body` straight to the
   repository (`.set({ ...patch })`). A caller with
   `hrms.attendance.policy_manage` can set any column, including `tenantId`
   and `companyId`, through `PUT .../policies/:id`. There is no validation, no
   audit and no acting user, and new policies default to `published`. This is
   a bug today, separate from this feature, and must be fixed before Phase 3.
2. **Regularization settings** (`PUT /hrms/attendance/settings/regularization`)
   upsert the input with no server-side validation. Needed before Phase 2.
3. **Two shift write paths** (attendance settings shifts and
   `applications/hrms/shifts`). Shifts are deferred until there is one.
4. **No Design System file-upload primitive.** Every upload screen hand-rolls
   `<input type="file">`. Under Article 8 this is reported to Dev3 (section
   11, PR 5); Phase 1 can use the same pattern as `ImportStepUpload.tsx`
   until then.

## 11. Implementation plan

Owners follow AGENTS.md Article 20. HRMS Settings screens
(`apps/web/src/applications/hrms/settings/**`) belong to **Dev1**, not Dev2,
so Dev2 has no step unless the team reassigns the review screen (then it is
a cross-owner change that Dev1 reviews). `apps/web/src/platform/**` and the
Design System belong to **Dev3**.

| #   | PR                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Owner | Depends on     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | -------------- |
| 0   | **This design and ADR-024** (docs only). Approval under Article 4.                                                                                                                                                                                                                                                                                                                                                                                            | Dev1  | —              |
| —   | **Spike, no PR:** call `generateContent` with a PDF and a DOCX as `inline_data` plus `responseSchema` on both configured models; record whether DOCX works, latency and token use for a 40-page handbook. Results go into ADR-024 before PR 1.                                                                                                                                                                                                                | Dev1  | 0              |
| 1   | **Platform AI document extraction (API).** `policyDocumentAssist` toggle in `AiFeatureToggles`, validation, defaults (`false`) and `resolveRuntimeConfig`; `POLICY_DOCUMENT_POLICY` and DOCX magic-byte check in `platform/data/files`; `aiDocumentExtraction.service.ts` (gate, request, timeout, log-safe failures) reusing `aiGemini.ts`. Tests with mocked `fetch`: gate cases, strict local-only, request carries only the instruction, schema and file. | Dev1  | Spike          |
| 2   | **AI settings toggle (web).** `AiSettingsPanel.tsx`: "Policy document assist" switch, off by default, with the data-use note (what leaves BEZENT, Google's tier terms).                                                                                                                                                                                                                                                                                       | Dev3  | 1              |
| 3   | **Proposals: table and analysis (API).** Migration and Drizzle schema for `hrms_settings_ai_proposals`; repository; `applications/hrms/settings/policy-assist` service with the Leave schema v1, instruction, post-processing, matching, pre-validation, live diff on GET, discard, dedupe, daily limit, stale and expiry sweeps; routes; platform audit events. DB-backed tests with the platform service mocked.                                            | Dev1  | 1              |
| 4   | **Apply for Leave (API).** Apply orchestrator calling the five Leave services in order; per-item results; drafts only; skipped dependants; version conflicts. Tests: permission denied, a validation failure mid-run, concurrent general-settings change, tenant isolation.                                                                                                                                                                                   | Dev1  | 3              |
| 5   | **File upload primitive (Design System),** if Dev3 accepts the Article 8 report: generic `FileUpload` (pick or drop, accept list, size limit, error state).                                                                                                                                                                                                                                                                                                   | Dev3  | —              |
| 6   | **Leave review screen (web).** Upload and statement, analyzing state with polling, review table, inline edits, apply results, discard, history. Tests for gate-closed, failed analysis, partial apply.                                                                                                                                                                                                                                                        | Dev1  | 4 (5 optional) |
| 7   | **Attendance hardening (API).** Validation for regularization settings; overtime and comp-off policies: field whitelist (fixes the tenant/company overwrite), validation, audit, acting user, `draft` default for new policies. Can ship before everything else; gap 1 should not wait for this feature.                                                                                                                                                      | Dev1  | —              |
| 8   | **Apply for Attendance (API).** Attendance schema targets; attendance policy as draft; regularization settings; overtime and comp-off with a per-item `hrms.attendance.policy_manage` check.                                                                                                                                                                                                                                                                  | Dev1  | 3, 4, 7        |
| 9   | **Attendance review screen (web),** reusing the PR 6 components in Attendance Settings.                                                                                                                                                                                                                                                                                                                                                                       | Dev1  | 6, 8           |
| 10  | **Holiday list (API and web).** Holiday target into a calendar the admin picks; publish stays manual.                                                                                                                                                                                                                                                                                                                                                         | Dev1  | 4, 6           |

PRs 1–6 are Phase 1 (Leave). Each PR runs the full validation gate (Article 29) and touches no settings API contract.

## 12. Open decisions

1. **Approve the new data flow?** Whole policy documents go to Google Gemini
   for companies that turn the feature on (ADR-024, amending ADR-022 item 5
   for this feature only).
2. **Unpaid-tier Gemini keys.** BEZENT cannot tell a paid key from an unpaid
   one. Options: a note in AI settings (proposed), an extra
   acknowledgement tick when turning the toggle on, or allowing the feature
   only with a company key and never the shared `GEMINI_API_KEY`.
3. **Who may turn the toggle on.** The AI settings `PUT` today also accepts
   `hrms.workforce.manage`. Should enabling `policyDocumentAssist` need
   `company.profile.edit` or `hrms.settings.manage` only?
4. **Persist proposals** in `hrms_settings_ai_proposals` with 30-day expiry
   (proposed), or stay stateless with no migration.
5. **Apply on the server** through the services in-process (proposed), or in
   the browser through the existing endpoints.
6. **Phase 1 scope:** Leave only (proposed), with Attendance after the
   hardening PR.
7. **DOCX in Phase 1:** only if the spike shows `generateContent` accepts it;
   otherwise PDF only.
8. **Limits:** 5 MB per file, 20 analyses per company per day, 30-day
   retention. Change any of these?
9. **Ownership:** the review screens sit in HRMS Settings, which Article 20
   gives to Dev1. Keep it that way, or hand them to Dev2 as a coordinated
   cross-owner change?
