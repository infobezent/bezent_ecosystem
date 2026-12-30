# Architecture Decision Records

<a id="adr-001"></a>

### ADR-001 — BEZENT is a modular business platform

BEZENT is architected as a platform of business applications sharing a
common core, not as a single-purpose HRMS product.

<a id="adr-002"></a>

### ADR-002 — HRMS is the first business application

Complete HRMS + Employee Self-Service is built first, inside
`applications/hrms`, without special-casing the platform around it.

<a id="adr-003"></a>

### ADR-003 — Employee Self-Service reuses HRMS domains

ESS is not a parallel system. It reuses the same domains and underlying
data as HR administration, differentiated by permissions and experience.

<a id="adr-004"></a>

### ADR-004 — Start with a modular monolith

One deployable frontend, one deployable backend, with clean internal
boundaries between platform and business applications. No microservices/
microfrontends until scale genuinely requires extraction.

<a id="adr-005"></a>

### ADR-005 — React + TypeScript + Vite frontend

Chosen for developer experience, ecosystem maturity, and fast local
iteration.

<a id="adr-006"></a>

### ADR-006 — Node.js + Express + TypeScript backend

Chosen for ecosystem maturity, team familiarity, and straightforward fit
with a modular-monolith Express app.

<a id="adr-007"></a>

### ADR-007 — MySQL relational database, accessed via Drizzle ORM

MySQL 8+ for relational integrity across tenant/organization/employee data.
Drizzle ORM chosen over Prisma, TypeORM, and Sequelize for its SQL-first
schema, strong TypeScript inference without codegen, first-class MySQL
support, and lightweight migration tooling. See
[DATABASE.md](DATABASE.md#why-drizzle) for the full comparison.

<a id="adr-008"></a>

### ADR-008 — Multi-tenant readiness from the foundation

Shared database, shared schema, `tenant_id`-scoped rows, with isolation
enforced server-side — designed for from the start even though no tenant
tables exist yet. See [DATABASE.md](DATABASE.md#multi-tenancy).

<a id="adr-009"></a>

### ADR-009 — User and Employee are separate concepts

Identity (`User`) and employment record (`Employee`) are distinct entities,
related but never merged. See
[DATABASE.md](DATABASE.md#user--employee-adr-009).

<a id="adr-010"></a>

### ADR-010 — Global BEZENT Design System

One design system (`design-system/`) consumed by every business
application; no application-specific or page-specific competing styling.
See [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md).

<a id="adr-011"></a>

### ADR-011 — Inline CSS is prohibited

`style={{ ... }}` / `style="..."` are disallowed throughout `apps/web`,
enforced by ESLint. Styling goes through design-system tokens and classes.
See [UI-RULES.md](UI-RULES.md).

<a id="adr-012"></a>

### ADR-012 — Old approved UI is selectively migrated, not copied wholesale

The separate, already-approved BEZENT UI is the visual source of truth but
is inventoried, classified, and migrated piece by piece in Phase 0B — never
copied as source folders or as `App.tsx` directly. See
[UI-MIGRATION.md](UI-MIGRATION.md).

<a id="adr-013"></a>

### ADR-013 — The documentation set is executable engineering policy

[AGENTS.md](../../AGENTS.md) (the BEZENT Engineering Constitution) and the
architecture documents it governs are not optional reference material —
they are binding on every human and AI contributor. Architecture, the
approved technology stack, database strategy, module ownership, dependency
direction, and global UI rules must never be silently changed; any such
change requires explicit justification, a new ADR, and explicit approval
before implementation. See
[AGENTS.md, Article 4](../../AGENTS.md#article-4--changing-this-stack).

<a id="adr-014"></a>

### ADR-014 — `modules/hrms` renamed to `applications/hrms`; Application vs. Module/Domain terminology adopted

**Justification:** "HRMS as a module" was ambiguous, because HRMS itself
contains many business capabilities (Attendance, Leave, Payroll, ...) that
are also naturally called "modules." This produced statements like "the
HRMS module contains modules," which obscure the actual hierarchy.

**Decision:** BEZENT adopts an explicit three-level vocabulary — **Platform
→ Business Applications → Business Modules/Domains**. `apps/api/src/modules/hrms`
and `apps/web/src/modules/hrms` are renamed to `apps/api/src/applications/hrms`
and `apps/web/src/applications/hrms`. "Module" (or "domain") is now reserved
for a capability _inside_ a business application (Attendance, Leave,
Payroll, ...); "application" (or "business application") is reserved for a
top-level BEZENT product (HRMS, and future CRM, Project Management,
Finance, Inventory, Support). Employee Self-Service remains a
permission-scoped experience within HRMS, never a separate application or
domain. See
[AGENTS.md — BEZENT Architecture Terminology](../../AGENTS.md#bezent-architecture-terminology)
for the full vocabulary and directory convention, and
[APPLICATION-BOUNDARIES.md](APPLICATION-BOUNDARIES.md) (formerly
MODULE-BOUNDARIES.md) for the boundary rationale.

**Approval:** explicit, given by the user as the instruction that produced
this ADR and the accompanying rename.

**Scope:** this is a terminology/structure correction only — no HRMS
features, no business database tables, no old-UI migration, and no new
business applications were introduced by this change.

<a id="adr-015"></a>

### ADR-015 — Adoption of Google Material Symbols Outlined for Global Icon Rendering

**Justification:** The BEZENT web platform is standardizing its design system
on Google Workspace visual aesthetics. Custom SVG paths in
`design-system/icons/definitions/` lacked unified optical sizing and font-variation
weights. Adopting Google Material Symbols Outlined delivers pixel-perfect alignment
with Google Workspace, standardizes glyph geometry, and eliminates manual SVG
maintenance.

**Decision:**

1. Load Google Material Symbols Outlined font via Google Fonts CDN in `apps/web/index.html`.
2. Keep `BezentIcon` and `BezentNavIcon` as the single canonical rendering boundary
   (`design-system/icons/`), updating their inner rendering engine to render the
   corresponding Material Symbol ligature glyph with themed CSS properties (`color`,
   `font-size`, fill state).
3. Map BEZENT domain and utility icon concepts to their exact Material Symbols
   Outlined glyph counterparts in the canonical registry.

**Approval:** explicit, approved by the user per Article 4.

<a id="adr-016"></a>

### ADR-016 — No Silent In-Memory Persistence Fallbacks

**Context:** Persistence repositories in backend domains previously contained fallback mechanisms that caught database connection errors and silently served or mutated data in in-memory maps or static fallback fixtures (e.g. `FALLBACK_MASTERS`, `inMemoryCases`, `memGeneral`). This allowed the API to start and respond with synthetic mock data even when the database was unconfigured, misconfigured, or unreachable, obscuring connection issues and causing non-deterministic state between application runs.

**Decision:**

1. All persistent business data operations must strictly target the configured MySQL database via Drizzle ORM.
2. In-memory, mock, or silent persistence fallback stores in runtime repositories are prohibited.
3. Database unavailability or unreachability must fail fast and explicitly by throwing `DatabaseConnectionError`, surfaced by the centralized error handler as HTTP `500 DATABASE_UNAVAILABLE`.

**Consequences:**

- Production-like behavior is deterministic across all environments; state cannot diverge into ephemeral memory.
- Database misconfigurations, network outages, or unreachable database instances are visible immediately rather than masked.
- Tests requiring persistence must execute against proper MySQL infrastructure rather than silently exercising memory fallbacks.
- Zero hidden fallback data stores remain in runtime code paths.

**Approval:** explicit, approved in PR #44 per Article 4.

<a id="adr-017"></a>

### ADR-017 — Centralized RBAC: roles, role assignments and a code-defined permission catalog

**Context:** Phases 1–3 introduced platform authentication (`users`,
`sessions`), company access (`memberships`) and a Super Admin flag
(`users.is_super_admin`). Authorization, however, is expressed as a single
role enum on `memberships` (`company_admin | hr_manager | employee | user`)
and a hard-coded role list in the Company Admin service. There is no
permission model, no effective-permission resolution, no custom roles, no
Manager role, and Company Admin role changes overwrite the previous role.
Business authorization therefore cannot follow the canonical chain
`User → Company Membership → Roles → Permissions → Capability` (Article 17).

**Decision:**

1. **Membership = company access.** `memberships` continues to record that a
   User may access a company. Its `role` column is retained for backward
   compatibility and is no longer the authorization source.
2. **Roles** live in a new `roles` table. System roles (`tenant_id` /
   `company_id` NULL, `is_system = true`) keep the existing identifiers
   (`company_admin`, `hr_manager`, `employee`, `user`) and add `manager`.
   Companies may create custom roles scoped to `(tenant_id, company_id)`.
   Roles are deactivated (status), never hard-deleted while assigned.
3. **Permissions** are a **code-defined catalog** with stable dotted
   identifiers (e.g. `company.users.invite`, `hrms.employees.update`,
   `ess.leave.apply`), grouped by area (Platform, Company Administration,
   HRMS, ESS, CRM, Project Management) — the same "system definitions ship in
   code" pattern as the Form Engine. System-role permission sets also ship in
   code (they cannot be edited at runtime); `role_permissions` maps a company
   **custom** role to catalog identifiers. Platform-scope permissions can never
   be attached to a company role; Super Admin remains `users.is_super_admin`
   only. Self-service (`ess.*`) permissions are granted by a linked, active
   Employee record — never by a role.
4. **Role assignments** live in a new `role_assignments` table
   `(user_id, role_id, tenant_id, company_id, status)`; a user may hold many
   roles per company. Existing `memberships.role` values are backfilled into
   `role_assignments` by migration.
5. **One effective-permission resolver** evaluates, per request and per
   selected company only: active session → active account → active
   membership → company/tenant not suspended → active role assignments →
   active roles → role permissions → module entitlements. Deny by default;
   permissions from different companies are never combined. Client-supplied
   company context is always re-validated server-side.

**Consequences:** Adds three tables (`roles`, `role_permissions`,
`role_assignments`) via an additive migration; no existing column is
dropped. Middleware `requireCompanyContext` / `requirePermission` replace
role-name checks. Securing the HRMS API with this model (removing
dev-context header trust) is delivered separately.

**Approval:** explicit, given by the user on 2026-09-29 per Article 4.

<a id="adr-018"></a>

### ADR-018 — Passwordless Email OTP authentication for every BEZENT user

**Context:** Platform authentication (Phase 1) used email + password for all
users, a dormant bootstrap path carried a hard-coded default Super Admin
password, and session tokens were stored in plain text. BEZENT has no email
delivery capability.

**Decision:**

1. **One passwordless flow for every user** — Super Admin, Company Admin, HR,
   Manager, Employee and any custom role. `POST /platform/auth/otp/request`
   issues a one-time code to the account email; `POST /platform/auth/otp/verify`
   exchanges it for a session. There is no role-specific login path or bypass.
   Password login (`POST /platform/auth/login`) is disabled; the password
   columns are retained (additive schema) but no longer grant access.
2. **Challenges** (`auth_otp_challenges`): 6-digit code stored only as an
   HMAC-SHA256 digest keyed by `OTP_SECRET`; 10-minute expiry; single use;
   at most 5 verification attempts, then locked; 60-second resend cooldown;
   request rate limits per email and per client IP. Requests for unknown or
   inactive accounts return the same response shape (no account enumeration)
   and send nothing.
3. **After verification** the existing session store issues the session and
   the ADR-017 resolver returns platform workspaces, companies, roles,
   permissions and workspaces. Authorization is still re-evaluated on every
   protected request; OTP changes only how a session is created.
4. **Session tokens are stored hashed** (SHA-256) in `sessions.token`.
   Sessions issued before this change remain valid until they expire.
5. **Email delivery** is a new platform capability (`platform/email`) using
   **nodemailer over SMTP**. Development and tests may use a local
   `email_outbox` table transport instead; production refuses to start
   without SMTP configuration and `OTP_SECRET`. Codes are never written to
   logs or audit metadata.

**Consequences:** Adds the `nodemailer` dependency (Tech Stack: email
delivery) and migration 0018 (`auth_otp_challenges`, `email_outbox`). The
existing web login page (password form) must move to the OTP flow — that is
the Multi-Login frontend work. Temporary passwords generated by provisioning
and invitations no longer grant access.

**Approval:** explicit, given by the user on 2026-09-29 per Article 4.

<a id="adr-019"></a>

### ADR-019 — Unification of HRMS Workforce Settings Hub (Retiring Legacy Administration & Mock Employee Settings)

**Context:** Historical HR settings had fragmented, non-persistent cards:
an "Administration" card (`id: 'onboarding'`) that housed Forms and Onboarding
alongside an empty `EmployeeNumberingSection` placeholder; a mock "Employees"
card with hardcoded client state and a dummy `setTimeout` save; and a mock
"HR Settings" card. The operational sidebar navigation already uses the
canonical concept **Workforce** (`/hrms/workforce/*`: Directory, Onboarding,
Transfers, Promotions, Offboarding, Records). Critical enterprise policies for
Probation, Notice Periods, and Transfer Approvals lacked database persistence
and configuration surfaces.

**Decision:**

1. **Unify all workforce configuration into one authoritative domain** —
   `Workforce Settings` (`/hrms/settings?module=workforce`), mirroring the
   rigor of Leave Settings (ADR-014).
2. **Retire and delete dead mock screens** — `EmployeesSettingsSection.tsx`
   and `HRSettingsSection.tsx` are removed. The Settings Hub card registry
   is updated to replace the 3 fragmented cards (`onboarding`, `employees`,
   `hr-settings`) with a single **Workforce** card (`id: 'workforce'`).
3. **Canonical 7-Tab Architecture** in `apps/web/src/applications/hrms/settings/workforce/`:
   - Tab 1: General & Auto-Numbering (ID sequence generator, employment types, work models, auto-provisioning).
   - Tab 2: Organization & Hierarchy (Designations, job levels, grades, reporting rules).
   - Tab 3: Registration & Custom Forms (Employee Registration Form builder & field editor).
   - Tab 4: Onboarding Workflows (Pre-boarding, dynamic stages, checklists, document requirements).
   - Tab 5: Probation & Confirmation (Probation duration, review workflow, extensions).
   - Tab 6: Transfers & Lifecycle (Movement types, dual-manager approvals, effective dates).
   - Tab 7: Offboarding & Clearance (Notice period matrix, buyout rules, 4-department No Dues clearance).
4. **Real Database Persistence** — Schema migrations add MySQL persistence for
   employee numbering sequences, employment types, probation policies,
   lifecycle policies, and offboarding/clearance matrices with strict tenant
   and company isolation.

**Consequences:** Eliminates confusing terminology and mock screens. Ensures
1:1 semantic alignment between the operational Workforce module and its
administrative settings hub.

**Approval:** explicit, approved by the user on 2026-10-31 per Article 4.

<a id="adr-020"></a>

### ADR-020 — Department Approved Headcount as a real, configurable data source

**Context:** The Workforce Overview's "Workforce Planning" section (Department
Staffing Health: Current Headcount, Approved Headcount, Capacity Utilization,
Staffing Gap) has no real backend source for "approved headcount" — there is
no such concept anywhere in the schema. The page currently fabricates it
(`Math.max(22, currentHeadcount + 6)` company-wide, and a hardcoded
`{'General Operations': 15, Engineering: 3, Finance: 2, 'Human Resources': 2}`
map per department), which violates the zero-fabrication requirement this
page is otherwise now held to. There is no honest way to compute this metric
without a real place for HR to record a department's budgeted headcount.

**Decision:**

1. **New additive table `department_headcount_budgets`**
   `(id, tenant_id, company_id, department_id, approved_headcount, updated_by_user_id, created_at, updated_at)`,
   tenant/company isolated, one row per `(company_id, department_id)` —
   a current snapshot, not a revision history (matches how every other
   workforce setting in ADR-019's hub is modeled; a history ledger can be a
   later addition if trending is actually needed). `approved_headcount` is a
   non-negative integer. A department with no row has **no approved
   headcount recorded** — the Overview must show that department's target as
   unavailable/empty (e.g. "Not Set"), never 0 and never a guessed number.
2. **Backend capability** under the existing `hrms/workforce` domain,
   standard layered architecture (routes → controller → service →
   repository), Zod-validated, tenant/company scoped like every other HRMS
   endpoint:
   - `GET /hrms/workforce/staffing-budgets` — list every active department
     with its current headcount (computed live from `employees`) and its
     `approvedHeadcount` (`null` when unset), gated by the existing
     `hrms.workforce.view` permission.
   - `PUT /hrms/workforce/staffing-budgets/:departmentId` — upsert one
     department's `approvedHeadcount`, gated by the existing
     `hrms.workforce.manage` permission.
3. **Workforce Overview wiring**: the Planning card reads each department's
   current headcount against its own real `approvedHeadcount` when set.
   Departments with no budget row are excluded from the company-wide
   aggregate (never contribute a fabricated number to it), and the card
   says so when one or more departments are unset, rather than silently
   understating or overstating the total.
4. **Settings UI**: a new tab or section inside the existing Workforce
   Settings hub (ADR-019) where HR can view and edit each department's
   approved headcount — without this, the schema/API have no way to be
   populated and the Overview would simply show "Not Set" everywhere
   indefinitely.

**Consequences:** Adds one table via an additive Drizzle migration; no
existing column is dropped or altered. Until HR populates it through the new
settings UI, the Workforce Overview's Planning card legitimately shows "Not
Set" / unavailable for approved headcount, capacity utilization, and staffing
gap — this is correct, honest behavior per the task's own rule ("if no
backend source exists, implement it" / "do not compromise data accuracy to
make the dashboard look populated"), not a regression from the previous
(fabricated) always-populated card.

**Approval:** _pending — awaiting explicit user approval per Article 4
before any implementation begins._

<a id="adr-021"></a>

### ADR-021 — Explicit rejection of unknown or inactive emails on OTP request (amends ADR-018)

**Context:** ADR-018 specified that `POST /platform/auth/otp/request` should
return the same `202` challenge shape for unknown or inactive accounts to
prevent account enumeration. In practice, users mistyping their work email
or unregistered users attempting to sign in silently land on the OTP entry
screen and wait indefinitely for an email that is never sent.

**Decision:**

1. Amend ADR-018 item 2: `POST /platform/auth/otp/request` checks whether the
   email belongs to an active user (or an active pending invitation that
   provisions an active user) **before** creating a challenge or sending an
   OTP email.
2. If no active account exists, the endpoint throws `BadRequestError('Invalid email', 'INVALID_EMAIL')` (`400`) and sends nothing.
3. Existing per-email and per-IP rate limits remain in place ahead of the user
   lookup so probing cannot bypass rate limiting.

**Consequences:** Trades away anti-enumeration on `/platform/auth/otp/request`
in exchange for immediate user feedback (`"Invalid email"`) when an email is
not registered or not active.

**Approval:** explicit, approved by the user on 2026-12-11 per Article 4.

<a id="adr-022"></a>

### ADR-022 — Platform AI Configuration & Zero-PII Smart Import Mapping

**Context:** BEZENT business applications (starting with HRMS Bulk Employee
Import, and later Recruitment, CRM, and ESS) benefit from AI-assisted
structured mapping. Today, the platform has no AI settings store, provider
abstraction, or privacy boundary, and bulk employee import rejects any
spreadsheet whose headers or date formats differ from the static template.

**Decision:**

1. **Cross-application `platform/ai` module** (`apps/api/src/platform/ai`
   and `apps/web/src/platform/ai`), keeping provider calls, encryption, and
   company settings domain-neutral per Article 3.
2. **Zero new runtime dependency:** Call the configured provider (default:
   Google Gemini REST API via built-in `fetch`, with `GEMINI_API_KEY` env
   fallback or AES-256-GCM encrypted per-company key).
3. **Additive schema table `company_ai_settings`** `(id, tenant_id,
company_id, enabled, provider, model, encrypted_api_key, features_json,
strict_local_only, updated_by_user_id, created_at, updated_at)` — tenant
   and company isolated, one row per `(tenant_id, company_id)`.
4. **Settings API & UI:**
   - `GET /api/v1/platform/ai/settings` and
     `PUT /api/v1/platform/ai/settings` (authenticated & company-scoped,
     permission-gated, never returning raw API keys — only `hasApiKey: boolean`).
   - Settings UI using existing Design System primitives (Zero Application
     CSS): master AI toggle, strict local-only mode toggle, provider/model
     selector, encrypted API key input, and feature toggles (`smartEmployeeImport`).
5. **Zero-Data-Leakage Smart Employee Import:** Local deterministic heuristics
   first detect the header row (e.g. Row 1–10), map common headers (`Employee Name`,
   `Email (login)`, `Probation`, `Emergency Contact`), and normalize dates
   (`DD-MM-YYYY` -> `YYYY-MM-DD`). When AI is enabled and `strictLocalOnly` is
   `false`, any remaining unmapped headers are sent to the LLM using **only
   column header labels and synthetic type tags** (`date_dd_mm_yyyy`, `email`,
   `phone`, `number`, `text`) — **never** employee cell values, PII, or
   company master data.

**Consequences:** Adds one additive Drizzle migration (`company_ai_settings`).
No existing import, auth, or settings path is broken when AI is disabled.

**Approval:** explicit, approved by the user on 2026-12-11 per Article 4.

### ADR-023 — BEZENT AI learns the app from the web navigation catalogs (amends ADR-022)

**Context:** The BEZENT AI Assistant (`POST /api/v1/platform/ai/chat`) knows
five hand-written topics in `apps/api/src/platform/ai/catalog`. Questions about
any other area (Payroll, Recruitment, Performance, Documents, company
administration pages, settings tabs) get a generic answer and no shortcut, and
every new page needs a second, hand-written entry in the API that drifts from
the real navigation. The web navigation catalogs (`hrmsNavigation.ts`,
`essNavigation.ts`, `companyAdminNavigation.ts`, `superAdminNavigation.ts`) are
already the documented single source of destinations, with a label,
description, search keywords, `permissionKey` and sub-navigation for each
page. They are pure data (type-only imports). The API may not import web code,
so using them is a new web → API data flow, which Article 4 requires to be
recorded here.

**Decision:**

1. **Generated manifest, no runtime cross-app import.** A web Vitest test
   (`apps/web/src/app/config/aiNavigationManifest.test.ts`) builds a manifest from
   the registered navigation catalogs, with full paths resolved by the same
   rule as `destinationPath`, and compares it with
   `apps/api/src/platform/ai/catalog/aiNavigation.generated.ts` using
   Vitest's built-in `toMatchFileSnapshot`. A stale file fails CI's `test`
   step; `vitest -u` on that test regenerates it. No new dependency, script
   runner or CI step. The generated file is listed in `.prettierignore` and is
   never edited by hand.
2. **Manifest content is product metadata only:** destination id, label,
   description, keywords, path, owning workspace and `permissionKey`. No
   icons, routes, components, tenant or company data. Tenant administration
   destinations are left out (not an assistant workspace).
3. **The API stays authoritative.** The assistant treats each manifest entry
   as an action: it is shown, offered to Gemini or suggested only when the
   caller holds its workspace and its `permissionKey` (aliases honoured),
   matching the sidebar rule in `shellNavigation.ts`. Entries without a key
   need the workspace only. (Amended: the first version also accepted
   `hrms.administration.view` for any `hrms.*` key, copying a sidebar override
   that has since been removed; that permission is a legacy alias of
   `hrms.employees.view`, which line managers hold.)
4. **Answers.** The five curated how-to topics stay. When none matches, the
   assistant matches the question against destination labels and keywords and
   answers locally with the matching pages the caller can open (or says the
   area is outside their access). In Gemini mode the model is offered only the
   caller's accessible destinations as action ids, under ADR-022's zero-PII
   prompt.

**Alternatives considered:**

- _Client sends its visible destinations with each question:_ always in sync
  with the deployed web, but the chat contract grows, every message carries
  the list, and the server would build answers from client-supplied text.
- _A `packages/shared-contracts` package holding navigation:_ a larger
  architecture change; the catalogs carry web-only fields (icons), and that
  package is reserved for API contracts.
- _Keep hand-written topics:_ no structural change, but coverage stays at five
  areas and drifts with every new page.

**Consequences:** Adding or renaming a page in a navigation catalog fails the
web test until the manifest is regenerated and committed with it, so the
assistant always ships knowing the current pages. The API gains one generated
file; dependency direction at runtime is unchanged (web and API still never
import each other).

**Approval:** explicit, approved by the user on 2026-12-12 per Article 4.

<a id="adr-024"></a>

### ADR-024 — BEZENT AI proposes HRMS Settings from an uploaded policy document (amends ADR-022)

**Context:** HR admins set up Leave and Attendance settings by hand, reading
their own company's policy documents (leave policy, attendance policy,
employee handbook). BEZENT AI cannot read documents today. The assistant
(ADR-023) answers text questions only. Smart import (ADR-022, item 5) sends
Gemini only column header labels and shape tags. To read a policy document,
the whole document has to go to the provider, and ADR-022 does not allow
that. The AI readiness audit (`BEZENT-AI-READINESS-AUDIT.md`, §6.2) also
found that every settings API writes and commits at once, so AI output needs
a proposal step before it reaches any setting. Article 4 requires this new
data flow, and the new table, to be recorded here before anything is built.
The full settings map, schema sketch and PR plan are in
[HRMS-AI-POLICY-DOCUMENT-ASSIST-DESIGN.md](HRMS-AI-POLICY-DOCUMENT-ASSIST-DESIGN.md).

**Decision:**

1. **New data flow, opt-in per company.** An HR admin may send one company
   policy document (PDF or DOCX, at most 5 MB) to the company's configured
   Gemini model. All of these must hold: AI is enabled, `strictLocalOnly` is
   `false`, a new feature toggle `features.policyDocumentAssist` is `true`
   (default `false`, separate from `smartEmployeeImport`), an API key
   resolves, and the admin ticks a statement that the file is a company
   policy with no employee personal data in it. In strict local-only mode the
   feature is off and the screen says why. There is no local fallback. This is
   the only exception to ADR-022 item 5, and it covers the document alone: the
   request carries no employee data, no company master data and no current
   settings values.
2. **No new dependency, no stored document.** The file goes to Gemini as
   inline data (base64 `inline_data`) in one `generateContent` call over
   built-in `fetch`, as in ADR-022. The Files API is not used (it keeps
   uploads on Google's side for 48 hours). BEZENT parses nothing locally and
   never stores the file: it keeps only the SHA-256, the sanitized file name,
   the size and the MIME type. Uploads are checked by a new
   `POLICY_DOCUMENT_POLICY` in `filePolicies.ts` and by magic bytes (`%PDF`,
   or a ZIP that contains `word/document.xml` for DOCX).
3. **Split by ownership.** `platform/ai` gains one domain-neutral service,
   `extractStructuredFromDocument`, that handles gating, the request, the
   timeout and log-safe failures, and knows no HRMS field. HRMS owns the
   proposal schema, the instruction, matching, the diff and the apply step,
   in `apps/api/src/applications/hrms/settings/policy-assist`. Platform never
   imports HRMS.
4. **Draft-only output.** The model returns JSON shaped by a response
   schema: proposal items, each with a target, field values, a verbatim
   source quote (at most 300 characters), a page number (PDF) and a
   confidence. It also lists policy clauses BEZENT cannot represent and
   clauses that contradict each other. The server keeps only whitelisted
   targets, fields and enum values, redacts quotes that match email, phone or
   ID-number patterns, matches leave types to existing ones by code or name,
   and flags values the existing validators would reject. The AI never writes
   a setting.
5. **Review, then apply through the existing services.** The admin sees each
   item's current value (read live when the review opens) next to the
   proposed value, the quote and the confidence. They can edit or untick any
   item, then apply. Applying calls the existing domain services in-process
   as that admin (`leaveTypesService`, `leavePoliciesService`,
   `leaveAccrualService`, `leaveRestrictionsService`,
   `leaveGeneralSettingsService`), so their validation, optimistic
   concurrency (`expectedCurrentVersionNumber`) and audit run unchanged. Each
   proposal covers one settings area, and its routes use the same permission
   as that area's settings writes (Leave: `hrms.leave.settings.manage`). New
   leave policies are created as `draft`, and attendance policies as draft
   versions. Activating or publishing stays a separate step in the existing
   screens. Locked or company-specific fields are never proposed: go-live
   date, leave year cycle after activation, departments, locations,
   approvers, payroll, devices and security.
6. **One additive table, `hrms_settings_ai_proposals`:** `(id, tenant_id,
company_id, area, status, source_file_name, source_file_sha256,
source_file_size, source_mime_type, model, items_json, unmapped_json,
failure_reason, created_by_user_id, created_at, updated_at, expires_at,
applied_at)`, tenant and company scoped. Rows expire after 30 days and are
   then deleted. Platform audit events `ai_policy_document_analyzed`,
   `ai_policy_proposal_applied` and `ai_policy_proposal_discarded` carry
   counts and the file hash only, never document text or quotes.
   `company_ai_settings.features` is a JSON column, so the new toggle needs no
   migration.
7. **Phased, Leave first.** Attendance policy and regularization settings
   follow once a hardening PR gives regularization settings server-side
   validation. Overtime and comp-off policies follow only after their write
   path gets validation, a field whitelist and audit: today it passes the
   request body straight to the database update. Shifts wait until there is
   one shift write path.

**Alternatives considered:**

- _Parse locally (`pdf-parse`, `mammoth`) and send text only:_ new
  dependencies, scanned PDFs would also need OCR, and tables lose their
  structure. The text still goes to Gemini, so the privacy gain is small. It
  would allow a local PII scan before sending, which this ADR cannot do for
  PDFs.
- _Local model through Ollama (AI readiness audit):_ documents stay on the
  company's own hardware, but it needs a new runtime and hardware per
  customer, and its accuracy is unknown. It can be added later as another
  provider behind the same platform service.
- _Gemini Files API:_ Google stores the file for 48 hours, with no benefit for
  one call on a file of at most 5 MB.
- _AI writes settings directly, or auto-applies high-confidence items:_
  rejected. A wrong leave quota changes balances and payroll, and confidence
  is reported by the model itself.
- _Stateless proposal (returned once, kept in the browser):_ no migration,
  but an analysis can take a minute, a refresh loses it, and nothing records
  which proposal led to which change.
- _Browser applies each item through the existing HTTP endpoints:_ the same
  route guards, but ordering (create a leave type before its entitlement),
  partial failures and proposal bookkeeping move into the browser.
- _Document chunks and embeddings (RAG):_ built for questions across many
  documents. One document per run does not need them.

**Consequences:** Companies that opt in send their policy documents to
Google, and the admin's review is the control on what the model proposes.
The change adds one migration, one platform service and one HRMS settings
folder. No settings API or contract changes. When a Leave or Attendance DTO
changes, the apply step must change with it; its tests cover each target.
Failures show as a failed analysis, never as an invented proposal
(Article 18).

**Approval:** _pending — awaiting explicit user approval per Article 4
before any implementation begins._

<a id="adr-025"></a>

### ADR-025 — Four-owner team: HRMS domains split into two full-stack groups

**Context:** Ownership (AGENTS.md Article 20, `.github/CODEOWNERS`,
`docs/COLLABORATION.md`) was written for three developers and split the work
by layer: Dev 1 owned all of `apps/api/**` and HRMS Settings, Dev 2 owned the
HRMS business frontend and could not touch the backend without coordination,
and Dev 3 owned the global frontend foundation. A fourth developer is joining.
The HRMS business frontend alone is about 150k tracked lines across fifteen
domains, and every HRMS feature also needs backend work that only Dev 1 could
do, so features waited on Dev 1. The three ownership documents had also
drifted apart: CODEOWNERS gave `apps/web/src/applications/hrms/` to Dev 1
while Article 20 and COLLABORATION.md gave it to Dev 2, and
`apps/web/src/administration/` and `apps/web/src/assets/` had no owner.

**Decision:**

1. **Four owners.** Dev 1 keeps platform and architecture, Dev 3 keeps the
   global frontend foundation, and the HRMS business domains are split
   between Dev 2 (People & Talent) and Dev 4 (Time & Pay).
2. **HRMS domain groups own their domain in both apps** (frontend and
   backend layers under `apps/{web,api}/src/applications/hrms/<domain>/`):
   - _Dev 2 — People & Talent:_ recruitment, onboarding, offboarding,
     employees, employee-administration, workforce, records, documents,
     promotions, transfers, milestones, overview. Future domains: Performance,
     Learning, Career, Assets.
   - _Dev 4 — Time & Pay:_ attendance, shifts, leave. Future domains:
     Timesheets, Payroll.
3. **ESS is shared by Dev 2 and Dev 4.** ESS is one experience over every
   domain (ADR-003), so its attendance and leave screens belong to Dev 4's
   domains and the rest to Dev 2's. Both are code owners of `ess/`, and either
   one reviews.
4. **Dev 1 keeps everything shared:** `apps/api/**` outside the HRMS domain
   folders (platform, `db/` schema and migrations, `app/`, `administration/`),
   HRMS Settings (web and api), `apps/web/src/administration/`, the shared
   HRMS wiring (`hrms/navigation`, `hrms/routes`, `hrms/api`,
   `hrms/components`, `apps/api/src/applications/hrms/{routes,__tests__}`)
   and `/.github/`. Dev 1 stays the primary reviewer for every schema and
   migration change, wherever it comes from.
5. **Dev 3 is unchanged** and also owns `apps/web/src/assets/`. HRMS module
   CSS stays under `design-system/styles/applications/hrms/` and needs Dev 3
   review.
6. **The rules do not change.** Dev 2 and Dev 4 follow the same backend
   (Articles 13–15), database, Design System and Git rules as everyone else.
   Ownership remains coordination guidance, not exclusive commit rights.
   CODEOWNERS, Article 20 and COLLABORATION.md are updated together and must
   agree.

**Alternatives considered:**

- _Split only the HRMS frontend between Dev 2 and Dev 4; backend stays with
  Dev 1:_ the smallest documentation change, but every HRMS feature would
  still wait on one backend owner.
- _Split by layer (a second backend owner):_ keeps layer specialists, but a
  feature still needs two people to ship, and the two backend owners would
  share the same domain folders.
- _Dev 4 joins without an area:_ no ownership change, but nobody owns the
  reviews for the new work.

**Consequences:** Dev 2 and Dev 4 can ship an HRMS feature end to end. Dev 1
reviews less HRMS business code and more schema, platform and shared wiring.
The HRMS navigation catalog, the router and `db/schema.ts` gain one more
regular editor, so the shared-file rules in COLLABORATION.md §8 matter more.
A future domain is placed in a group when it is first built; any other
reassignment is a new ADR.

**Approval:** explicit, approved by the user (Dev 1, Architecture
Maintainer) on 2026-12-14 per Article 4. It takes effect when the PR that
adds it merges after review by the other owners.

<a id="adr-026"></a>

### ADR-026 — PDF text extraction dependency (`pdfjs-dist`) for Hiring ATS Resume Parsing (Approved)

**Status:** Approved (2026-12-15).

**Context:** BEZENT's Hiring ATS Phase 2 requires reliable server-side text extraction from candidate PDF resumes across compressed streams, font encodings, and multi-page layouts. The lightweight zlib stream literal scanner used for HR policy documents is insufficient for arbitrary candidate resumes.

**Decision:** Introduce `pdfjs-dist` (legacy Node build, exact pinned version `>= 4.2.67` with CVE-2024-4367 fix, no caret range) in `apps/api` for Phase 2 asynchronous resume text extraction inside `platform/workers`, paired with pure-Node `node:zlib` ZIP-XML (`w:t` text only) extraction for DOCX reusing Phase 1 zip-bounds checks.

**Mandatory Conditions:**

1. **PDF (`pdfjs-dist`):** Use `pdfjs-dist` legacy Node build, exact pinned version `>= 4.2.67`, no caret range. Set `isEvalSupported: false`. Enforce max pages (`30`), max extracted text length, and per-job timeout. Run **only inside the background worker**, never in the API request path.
2. **DOCX:** Keep pure-Node `node:zlib` ZIP-XML extraction (`w:t` text only), reusing Phase 1 zip-bounds checks. Do **not** add `mammoth`.
3. **No `pdf-parse`:** Do **not** install `pdf-parse`.
4. **OCR Deferred:** Scanned/image-only PDFs without embedded text transition to `parseStatus = 'failed_no_text'` with a manual-entry fallback; OCR is deferred to a later phase.

**Alternatives considered:**

- _Custom pure-Node PDF parser:_ brittle on ToUnicode CMap tables and compressed object streams.
- _`pdf-parse` / `mammoth`:_ explicitly excluded in favor of pinned `pdfjs-dist` and pure-Node ZIP-XML.
- _External SaaS resume parser:_ violates BEZENT's `strictLocalOnly` default (ADR-022) and adds external vendor lock-in.

**Consequences:** Adds exact-pinned `pdfjs-dist` to `apps/api/package.json`. Phase 2 worker enforces `isEvalSupported: false`, 30-page cap, text cap, and per-job timeout.

**Approval:** Approved by maintainer on 2026-12-15 with the conditions above.

<a id="adr-027"></a>

### ADR-027 — jsdom for component tests that need a DOM

**Context:** Web tests render with `renderToStaticMarkup`, which cannot run
effects, move focus or dispatch events. Keyboard behaviour of shared
primitives (the Modal focus trap, focus restore, Escape handling) could only be
checked by hand in a browser.

**Decision:** Add `jsdom` as a development dependency of `apps/web`. It is
opt-in per file with `// @vitest-environment jsdom`; every other test keeps
the default Node environment. Tests drive components with `react-dom/client`
and `act`, so no testing library is added.

**Alternatives considered:**

- _Playwright end-to-end suite:_ covers real layout and whole flows, but needs
  browsers, a running API and a seeded database in CI. Still open as its own
  decision.
- _happy-dom:_ faster, but less complete than jsdom.

**Consequences:** jsdom has no layout engine, so tests must stub measurements
such as `getClientRects`, and visual behaviour (wrapping, themes) still needs
a browser check.

**Approval:** approved by the user on 2026-12-16 per Article 4.

## Recording a new ADR

<a id="adr-028"></a>

### ADR-028 — BEZENT AI sends recent messages so it can answer follow-up questions (amends ADR-022)

**Status:** Approved (2026-12-29).

**Context:** `POST /platform/ai/chat` takes one question. After "How do I
apply for leave?", the question "and how do I cancel it?" reaches Gemini
alone, so "it" means nothing and the person gets a generic answer. ADR-022
allows only the current question to leave BEZENT as free text. Sending earlier
messages widens that, so Article 4 requires it to be recorded here first.

**Decision:**

1. The request gains an optional `history`: at most the last 6 messages (3
   questions and their answers), each with a role and at most 1000
   characters. The server rejects anything longer. Clients that send no
   history keep working.
2. Every history message is masked with `maskForExternalModel`, like the
   question. No other data is added: no names, records, tenant or company ids.
3. History is sent only when Gemini would be called anyway. Strict local-only
   mode, a missing API key and confident local answers ignore it.
4. The browser holds the conversation in memory, as today. The server neither
   stores nor logs it. "New conversation" clears it.
5. History comes from the client, so it is untrusted. It gives the model
   context only; suggested pages are still filtered by the caller's own
   permissions on the server.
6. An answer that used history is not cached, because it depends on more than
   the question.

**Alternatives considered:**

- _Store conversations on the server:_ needs a table, retention rules and
  access rules for personal text, for no gain over sending 6 messages.
- _Resolve follow-ups locally:_ no new data leaves BEZENT, but matching "it"
  to an earlier topic with keywords fails on most real questions.
- _Do nothing:_ no extra data or cost, and follow-up questions stay broken.

**Consequences:** Up to 6 earlier masked messages go to Google with a
follow-up question, and those calls use more input tokens and skip the cache.
Masking catches emails and digit runs, not names a person types.

**Approval:** explicit, approved by the user on 2026-12-29 per Article 4.

<a id="adr-029"></a>

### ADR-029 — BEZENT AI answers from the caller's own records, starting with leave balance (amends ADR-022)

**Status:** Approved (2026-12-29).

**Context:** People ask "how much leave do I have left?". BEZENT AI could only
name the page, because ADR-022 keeps every record away from the model. The
answer already exists in the Leave module.

**Decision:**

1. An application registers an `AiRecordAnswer` with `platform/ai` at startup,
   as it does with media access rules. `platform` still imports no application
   code. The first one is `my_leave_balance`, owned by the Leave module and read
   through the same service as the Leave page.
2. The employee is the one the server resolved for the signed-in user. Nothing
   in the question or the request can name another person.
3. A clear question is recognised on the server. For any other wording Gemini
   may return the record's id; it is told the id and a description, never the
   data. The server then reads the record and writes the reply itself.
4. The caller must be able to open the page that shows the same data.
5. The reply is marked `source: 'records'`. It is never cached, and the client
   replaces it with a fixed placeholder in the history it sends (ADR-028).
6. Read only: a record answer changes nothing and submits nothing.
7. With company AI off, no record is read. Strict local-only mode still answers,
   because nothing leaves BEZENT.

**Alternatives considered:**

- _Give the data to the model and let it word the reply:_ more natural text, but
  sends employee data outside and risks wrong numbers.
- _Import the Leave service into `platform/ai`:_ less code, but breaks the
  dependency direction in AGENTS.md Article 3.

**Consequences:** Replies have fixed wording. If the model picks the record for
a question about someone else, the reply still shows only the caller's own
balance and says "your". Each further record needs its own registration.

**Approval:** explicit, approved by the user on 2026-12-29 per Article 4.

<a id="adr-030"></a>

### ADR-030 — Employees apply for leave from a card in BEZENT AI (amends ADR-022)

**Status:** Approved (2026-12-29).

**Context:** "I need sick leave tomorrow" already gives a link to a prefilled
form. People expect to finish the request where they typed it.

**Decision:**

1. When the server reads leave dates in the question, the chat answer carries
   a `card` with the dates and, when named, the leave type and half day. The
   card is data only. The host app renders it with a component owned by ESS,
   so `platform/ai` still imports no application code.
2. The card uses the existing `/ess/leave`, `/ess/leave/preview` and
   `/ess/leave/apply` endpoints. There is no new write path, so every leave
   rule, permission check and duplicate check stays in the Leave module.
3. Only a click on Submit sends the request. Typing "yes, submit it" does not.
4. The request is always for the signed-in employee.
5. A question that gives a card is answered without the model. The question and
   its answer are replaced by a placeholder in the history sent later
   (ADR-028), and the reason and result never enter the conversation.
6. The card appears only for people who can open the Apply Leave page.
7. Requests that need a document, or more days than the balance, go to the full
   form.

**Alternatives considered:**

- _Let the model call a submit tool:_ a misread message could file a request,
  and health details would reach the model.
- _Keep only the link:_ no new code, but the person leaves the conversation for
  a one-line request.

**Consequences:** A leave message the server cannot read may still go to the
model, masked, as any question does. Other request types can reuse the card
mechanism, but each needs its own decision.

**Approval:** explicit, approved by the user on 2026-12-29 per Article 4.

<a id="adr-032"></a>

### ADR-032 — Company settings are set up from questions, and a person reviews every change

**Status:** Approved (2026-12-29). Step 3 needs a separate approval.

**Context:** BEZENT AI reads an uploaded policy and offers to apply what it
finds. When strict local-only mode is off, the whole file goes to Gemini, but the
separate company setting that ADR-024 requires does not exist. Applying is also
unreliable: Leave rules belong to leave types, not to the general settings they
were sent to; Attendance reuses the start date of the published policy, which
the server refuses, and could publish a draft someone else left unfinished. Old
values are not shown and nothing can be left out.

**Decision:**

1. Settings are set up mainly by asking an administrator a short list of
   questions. Settings that differ for every company (shift times, holidays,
   approvers, publishing a policy) stay on their own pages, on a checklist. Setup
   is not shown as complete until the required ones are done.
2. Nothing is saved until a person reviews it and clicks Save. The old and new
   values are both shown, and any change can be left out.
3. Leave and Attendance policies are saved as drafts only. Publishing is a
   separate action with a start date of today or later. A draft that already
   exists is never touched.
4. Settings that take effect at once say so.
5. Only the existing services, permissions, validation and audit are used.
6. If one part fails, the result says what was saved, what was not and why.
7. An uploaded file is never sent to an external model unless the company has
   turned that on and the administrator confirms it for that file. The default is
   off. The file is never stored.
8. A model never saves a value. It may only fill in answers for review.
9. Answers are shown as examples before saving, and answers that contradict each
   other are refused.

**Steps:** (1) Make policy upload safe: no external model, old and new values,
and links instead of saving for Leave and Attendance. (2) The questions, review
and checklist. (3) Optional reading of a file by Gemini, under rule 7.

**Alternatives considered:**

- _Let the model apply settings:_ a misread leave quota or notice period changes
  balances and pay without anyone noticing.
- _Repair Leave and Attendance saving in the upload card:_ it would need leave
  types and dated drafts, which step 2 builds properly.

**Consequences:** Until step 3, policy upload finds less, and scanned PDFs cannot
be read.

<a id="adr-033"></a>

### ADR-033 — HR attaches policies, approves one plan, and BEZENT AI applies the settings (amends ADR-032)

**Status:** Approved (2026-12-30). A language model for step C needs a separate approval.

**Context:** ADR-032 sets up company settings from questions and saves
Attendance and Leave policies as drafts, each published by hand. HR wants to
attach the company's policy files, approve one plan and have the settings
applied without visiting each page. Policies also leave gaps, disagree with each
other, and contain rules BEZENT has no setting for.

**Decision:**

1. **Attach.** HR attaches up to 15 policy files. They are read on our server.
   Files are not stored, and ADR-032 rule 7 still governs any external model.
2. **Plan.** BEZENT AI builds one plan. Each line shows the setting, the old and
   new value, and the file and sentence it came from. The plan also lists what is
   missing, where files disagree, and rules BEZENT has no setting for. A missing
   value becomes a question; it is never guessed.
3. **Approve.** HR answers the questions, can untick any line, and approves once.
   Settings that change pay (late deductions, notice buyout, loss of pay) are a
   separate group with its own tick.
4. **Apply.** After approval the plan is applied through the existing services,
   as the person who approved it, with their permissions, validation and audit.
   The target is under two minutes, with progress on screen.
5. **Publishing (changes ADR-032 rule 3).** Attendance and Leave policies may be
   published by the same approval, only when the plan names the policy and its
   start date, which is today or later. An unfinished draft made by someone else
   is never touched; that part stops and says so.
6. **Only what was approved.** The approval covers that exact plan. If a setting
   changed after the plan was made, that line is not applied and is shown again.
   Repeating a request does not apply anything twice.
7. **If a part fails,** the others continue. The result says what was saved, what
   was not and why, and HR can retry only the failed part.
8. **Undo.** Old values are kept with the plan. Ordinary settings can be put back.
   A published policy is replaced by a new version, because attendance or leave
   may already have used it.
9. **Never automatic:** salaries, payroll locking, leave balance adjustments,
   deleting data, choosing which person approves, and devices.
10. **Structure.** `platform/ai` holds the plan and does not import HRMS. HRMS
    registers which settings it can read and apply, as it does for AI records. The
    plan, its short source quotes and its result are stored in a new table.

**Steps:**

- **A. Read and plan.** Several files, all supported settings, questions,
  disagreements. Read-only. Includes the ADR-032 step 2 questions.
- **B. Approve and apply.** Rules 3 to 8.
- **C. Conversation.** Answers HR's questions about the plan and the policies in a
  friendly, professional tone, quoting the policy. Known questions work without a
  model. Free-form questions need a language model, which is a separate approval.

**Alternatives considered:**

- _Apply without approval:_ a misread notice period or leave quota changes pay and
  balances unnoticed.
- _Let a model save the settings:_ refused by ADR-032 rule 8, which stays.
- _Keep publishing by hand:_ safest, but HR would still visit several pages.

**Consequences:** One approval can now publish policies, so the plan screen has to
be clear about start dates and pay. A new table needs a migration. Wording the
local rules do not know becomes a question to HR instead of a setting.

**Approval:** explicit, approved by the user on 2026-12-30 per Article 4.

Adding ADR-017 and beyond follows the process defined in
[AGENTS.md, Article 4](../../AGENTS.md#article-4--changing-this-stack):
justification → ADR entry here → explicit approval → implementation, in
that order.

<a id="adr-034"></a>

### ADR-034 — Session length by access after Email OTP sign-in (amends ADR-018)

**Context:** Sessions lasted 24 hours. Email OTP is the only production sign-in,
so every user had to request and enter a new code every day. One long session
for everyone would leave administrator and HR accounts exposed for too long.

**Decision:**

1. An Email OTP session lasts a fixed time from sign-in; activity does not
   extend it:

   | Effective access                                                              | Session  |
   | ----------------------------------------------------------------------------- | -------- |
   | Self-service and what the system Manager role grants                          | 30 days  |
   | Any other company permission (HR, payroll, compensation, reports, settings)   | 7 days   |
   | Super Admin, Tenant Admin, or any permission to change company administration | 24 hours |

2. The tier comes from effective permissions (ADR-017), never a role name, and
   the strictest tier across the user's companies applies. A permission added
   later is 7 days until it is granted to the Manager role.
3. Session age is checked again against current access on the access overview,
   company-scoped, Tenant Admin and Super Admin requests. A user promoted
   during a longer session gets `401 SESSION_REVERIFICATION_REQUIRED` and signs
   in again.
4. Review/development password sessions stay at 24 hours.
5. Signing out still revokes the session, and a new browser or device needs its
   own code. Account status and permissions are still checked on every request.

**Alternatives considered:**

- _30 days for everyone:_ simplest, but leaves the most powerful accounts open
  longest.
- _Separate trusted-device token with daily sessions:_ needs a new table and a
  code-free sign-in path.
- _Rolling expiry:_ an active session might never ask for a code again.

**Consequences:** A stolen token or unattended signed-in browser stays usable
until its tier's limit unless the user signs out. There is no "sign out of all
devices" yet; suspending the account is the way to cut off a lost device. No
schema change; sessions issued earlier keep their original expiry.

**Approval:** session lengths approved by the user on 2026-12-30 per Article 4.
