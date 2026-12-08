# BEZENT HRMS — Phase 5: Tenant Admin Production Readiness Audit

**Audit Date:** 2026-12-07  
**Audit Mode:** Strict Read-Only Evidence-Based Audit  
**Canonical Frontend:** `apps/web/src/administration/tenant-admin/`  
**Canonical Backend:** `apps/api/src/administration/tenant-admin/`  
**Production Readiness Verdict:** **NOT READY**

---

## 1. Executive Summary

Across Phases 0–4, the BEZENT Tenant Admin module achieved strong foundational tenant-isolation middleware (`requireTenantAdmin`, `requireTenantAdminCompanyContext`), clean modular architecture (Phase 1 cleanup), full CRUD wiring across tenant and company workspaces (Phase 2), critical contract/lifecycle fixes (Phase 3), and a streamlined 6-section UI with `StatCard` (Phase 4). Automated checks pass: `format:check` (`0`), `lint` (`0` errors), `typecheck` (`0`), `build` (`0`), frontend Vitest (`151/151`), and backend Vitest (`166/166` against live MySQL).

However, **the module is NOT READY for production** due to **6 High-severity blockers** across state enforcement, invitation concurrency/acceptance, frontend context/data accuracy, observability, and test depth:

1. **Suspended/Inactive State Bypasses (`F-01`):** `grantCompanyAccess` (`X-Company-Id` vs `body.companyId`), `inviteUserToCompany`, and `assignExistingTenantUser` do not enforce `company.status === 'active'`; `requireTenantAdmin` and `accessResolverService` allow `inactive` entities; admin/role assignments do not verify `user.status === 'active'`.
2. **Invitation Lifecycle & Concurrency Gaps (`F-02`):** Concurrent `inviteUserToCompany`/`inviteMember` lack `FOR UPDATE` locks and pending unique constraints; `companyAdminService.acceptInvitation` reads outside `tx` without `FOR UPDATE` and `otpAuthService` swallows acceptance errors; `resendCompanyInvitation` blocks resending `expired` invitations; expired invitations leave pre-provisioned `active` memberships intact.
3. **Double Provider Mount & 20-Member Count Cap (`F-03`):** `AppRouter.tsx` and `tenantAdminRoutes.tsx` both mount `<RequireTenantAdminWorkspace>` (`<TenantAdminProvider>`), firing duplicate `/context` calls; `TenantAdminDashboardPage`, `TenantProfilePage`, and `CompanyOverviewPage` call `listMembers()` without pagination (`limit=20` default), undercounting tenants/companies with >20 users.
4. **Silent Background Worker Failures, Incomplete Shutdown & No Structured Logging (`F-04`):** `BackgroundWorkerRunner` has empty `catch {}` blocks, `main.ts` omits two leave schedulers from `shutdown()`, and `apps/api` lacks structured logging/request correlation.
5. **Frontend DOM/Interaction Coverage Gap (`F-05`):** 100% of frontend tests (`151/151`) use `react-dom/server` `renderToStaticMarkup` with zero DOM/event/`useEffect` testing, while `db`-dependent backend tests silently return early if DB config is absent.
6. **Unbounded Company Access Query (`F-06`):** `listCompanyMembersAndInvitations` loads all company memberships, roles, and invitations into memory without SQL pagination.

---

## 2. Audit Scope and Methodology

This audit inspected the live codebase (read-only) across nine dimensions:

- **A. Authentication & Authorization**
- **B. Tenant & Company Isolation (13 boundaries)**
- **C. API Contract & Integration Integrity**
- **D. Database & Transaction Integrity**
- **E. 14 End-to-End Business Workflows**
- **F. Frontend Production Quality**
- **G. Performance & Scalability**
- **H. Observability & Operational Readiness**
- **I. Test Coverage & Regression Safety**

No source files, schemas, migrations, configs, or tests were modified. Verification commands were executed against the local workspace and local MySQL test database (`bezent_test`).

---

## 3. Repository and Architecture Overview

- **Monorepo:** npm workspaces (`apps/api`, `apps/web`), TypeScript 5.7, Express + Drizzle ORM + MySQL2 (`apps/api`), React + Vite + React Router (`apps/web`).
- **Backend Mounts:**
  - `/api/v1/tenant-admin` → `tenantAdminRouter` (`apps/api/src/administration/tenant-admin/routes/tenantAdmin.routes.ts:10`) guarded by `requirePlatformAuth, requireTenantAdmin`.
  - `/api/v1/tenant-admin/companies/:companyId/organization` → delegated `organizationRouter` (`apps/api/src/platform/organization/routes/organization.routes.ts:8`) guarded by `requireTenantAdminCompanyContext` + `requireAnyPermission`.
  - `/api/v1/platform` → `platformTenantAdminRouter` (`platformTenantAdmin.routes.ts:15`) guarded by `requirePlatformAuth, requireSuperAdmin`, and `mediaRoutes` (`apps/api/src/platform/data/routes/media.routes.ts:21`).
- **Frontend Architecture:**
  - Mounted in `apps/web/src/app/router/AppRouter.tsx:185-199` → `ShellLayout` → `tenantAdminRoutes` (`apps/web/src/administration/tenant-admin/routes/tenantAdminRoutes.tsx:102`).
  - Zero Application CSS rule (`AGENTS.md` Art. 7) verified: `0` `.css` files and `0` `style={{` usages under `apps/web/src/administration/tenant-admin/`.

---

## 4. Six-Section Navigation and Page Inventory

| #   | Section (`tenantAdminNavigation.ts`) | Destination ID     | Child Route(s)                                                                                                          | Page / Component                                                                                                                                                                                       |
| --- | ------------------------------------ | ------------------ | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | **Overview**                         | `overview`         | `dashboard`                                                                                                             | `TenantAdminDashboardPage`                                                                                                                                                                             |
| 2   | **Organization**                     | `organization`     | `tenant/details`, `tenant/companies`, `organization/structure`, `organization/work-locations` (+ `:companyId/*`, `new`) | `TenantProfilePage`, `TenantCompaniesPage`, `CreateCompanyPage`, `CompanyContextResolver`, `CompanyOverviewPage`, `CompanyOrganizationStructurePage`, `CompanyDepartmentsPage`, `CompanyLocationsPage` |
| 3   | **Workforce & Access**               | `workforce-access` | `access/users/members`, `access/users/invitations`, `access/roles` (+ `:companyId/access`)                              | `TenantMembersPage`, `TenantInvitationsPage`, `TenantRolesPage`, `CompanyAccessPage`                                                                                                                   |
| 4   | **Applications**                     | `applications`     | `applications/access`, `applications/companies` (+ `:companyId/applications`)                                           | `TenantApplicationAccessPage`, `CompanyContextResolver`, `CompanyApplicationsPage`                                                                                                                     |
| 5   | **Governance**                       | `governance`       | `governance/audit-logs`                                                                                                 | `TenantAuditLogsPage`                                                                                                                                                                                  |
| 6   | **Settings**                         | `tenant-settings`  | `settings/branding`, `settings/configuration` (`applications/setup` redirects)                                          | `TenantBrandingSettingsPage`, `TenantConfigurationPage`                                                                                                                                                |

_Dead/unused files:_ `TenantApplicationSetupPage.tsx` (unrouted) and `TenantCompanyContextBar.tsx` (unimported).

---

## 5. Authentication and Authorization Findings

- **Verified Strong Controls:**
  - `requirePlatformAuth` (`auth.middleware.ts:46-66`) validates JWT/HttpOnly cookie via `authService.validateToken`, rejecting `user.status !== 'active'` (`403`).
  - `requireTenantAdmin` (`tenantAdmin.middleware.ts:39-104`) derives tenant authority server-side from `tenant_admins` (`status = 'active'`). Client `x-tenant-id` / `?tenantId` is strictly validated against active `tenant_admins` rows (`lines 59-75`).
  - `requireTenantAdminCompanyContext` (`tenantAdmin.middleware.ts:116-168`) enforces `company.tenantId === req.tenantAdminContext.tenantId` (`403 CROSS_TENANT_COMPANY_ACCESS_DENIED`) and resolves `req.access` via `accessResolverService.resolveCompanyAccess`.
  - `assertUserEligibleForTenant` (`tenantAdmin.service.ts:288-343`) blocks Super Admins (`SUPER_ADMIN_ACCOUNT_RESTRICTED`) and cross-tenant users/invites.
  - `revokeTenantAdmin` (`lines 571-615`) and `assertNotLastCompanyAdmin` (`lines 345-369`) enforce last-admin safety with `FOR UPDATE` locking.
- **Gaps Found:**
  - `requireTenantAdmin` blocks `suspended`/`archived` tenants but allows `inactive` tenants (`tenantAdmin.middleware.ts:90`).
  - `accessResolverService.resolveCompanyAccess` (`accessResolver.service.ts:79,85`) blocks `suspended` companies/tenants but allows `inactive` companies/tenants and `archived` tenants.
  - `assignTenantAdmin`, `grantCompanyAccess`, `assignExistingTenantUser`, and `updateCompanyUserRole` do not check `user.status === 'active'` (`F-01`).

---

## 6. Tenant and Company Isolation Findings

All **13 security boundaries** were traced from route → controller → service → repository → DB:

1. **Tenant Profile (`GET/PATCH /tenant`):** Scoped by `req.tenantAdminContext.tenantId`; `validateUpdateTenantProfile` allowlists `name`, `contactEmail`, `contactPhone`.
2. **Companies (`GET/POST /companies`, `GET/PATCH /companies/:id/{context,profile}`):** `createCompanyForTenantAdmin` uses `req.tenantAdminContext.tenantId` + `FOR UPDATE` on `tenants`; `companyService` verifies `comp.tenantId === tenantId`.
3. **Org Structure (`/companies/:id/organization/structure*`):** Guarded by `requireTenantAdminCompanyContext` + `requireAnyPermission`; repos filter by `(tenantId, companyId)`.
4. **Departments (`/companies/:id/organization/departments*`):** Guarded by `requireTenantAdminCompanyContext` + `requireAnyPermission`; repo filters by `(tenantId, companyId)`.
5. **Work Locations (`/companies/:id/organization/{work-locations,locations}*`):** Guarded by `requireTenantAdminCompanyContext` + `requireAnyPermission`; repo filters by `(tenantId, companyId)`. _(Note: `workLocation.repository.ts:42` does not escape `%`/`_` in `LIKE`.)_
6. **Members (`GET/POST /members`, `GET /members/:userId`, `promote-admin`, `demote-admin`, `/admins*`):** Cross-tenant users/invites blocked; `getMember` verifies membership/admin in `tenantId`; `promoteMemberToAdmin` verifies active membership in `tenantId`.
7. **Invitations (`GET /invitations`, `invite`, `resend`, `cancel`):** Filtered by `tenantId` + `companyId`.
8. **Roles & Permissions (`POST/DELETE .../roles*`, `PATCH .../role`, `roles-overview`):** `resolveRoleRowsOrThrow` restricts to system roles or `(tenantId, companyId)` custom roles.
9. **Company Access (`grantCompanyAccess`, `revokeCompanyAccess`, `assign`):** _Gap:_ `POST /members/:userId/companies` reads `X-Company-Id` in middleware vs `body.companyId` in service without `comp.status` check (`F-01`).
10. **Company Applications (`GET /applications`, `GET/POST .../applications/*`):** `parseModuleCode` allowlists `hrms|crm|project_management`; `enableCompanyApplication` enforces `isTenantEntitled`.
11. **Audit Logs (`GET /audit-logs`):** `listTenantAuditLogs` unconditionally filters `eq(auditLogs.tenantId, tenantId)`.
12. **Branding (`POST/DELETE /tenant/{logo,banner}`, `POST/DELETE /companies/:id/logo`, `PATCH .../branding`, `GET /platform/media/*`):** Scoped by `tenantId` / `companyId`; magic-byte + MIME validation enforced; `media.routes.ts` blocks `..` traversal and verifies tenant membership/admin. _(Minor: `Cache-Control: public` on authenticated media at `media.routes.ts:62`.)_
13. **Tenant Configuration (`GET /context`, `GET /tenant`, `GET /applications`, `GET /companies`):** Scoped by `req.tenantAdminContext.tenantId`.

---

## 7. API Contract Matrix (Key Discrepancies)

| Feature / Page                                                         | API Endpoint                                         | Verified Contract Status & Discrepancies                                                                                                                                                                             |
| ---------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TenantProfilePage` & `EditTenantProfileDrawer`                        | `GET/PATCH /tenant`                                  | **Partial (`F-09`):** `EditTenantProfileDrawer` shows 5 disabled unpersisted fields (`industry`, `country`, `state`, `city`, `contactName`).                                                                         |
| `EditCompanyDrawer`                                                    | `PATCH /companies/:id/profile`, `PATCH .../branding` | **Mismatch (`F-07`):** Drawer sends `name` (ignored by `companyService.updateCompanyProfile`) and allows `2MB` logo (vs `1MB` in `CreateCompanyPage`); `updateCompanyBranding` not exposed in drawer.                |
| `CreateCompanyPage`                                                    | `GET /applications`, `POST /companies`               | **Fallback Risk (`F-08`):** `.catch()` on `listApplications()` falls back to hardcoded all-entitled `hrms/crm/pm`.                                                                                                   |
| `TenantCompaniesPage`                                                  | `GET /companies`                                     | **Inconsistent (`F-10`):** `companyRepository.enrichCompanies` returns `enabledModules: []` for new companies without explicit `tenant_modules` rows, whereas `getCompanyApplications` defaults `hrms` to `enabled`. |
| `TenantAdminDashboardPage`, `TenantProfilePage`, `CompanyOverviewPage` | `GET /members`                                       | **Bug (`F-03`):** Calls `listMembers()` without `limit`, capping `members.length` at 20 on >20-user tenants/companies.                                                                                               |
| `TenantMembersPage`                                                    | `GET /members`                                       | **Minor:** `validateListMembersQuery` omits `status` param even though `listTenantMembers` supports `filter.status`.                                                                                                 |
| `CompanyAccessPage`, `AddCompanyUserModal`                             | `GET .../access/users`, `GET .../available-users`    | **Aligned:** Phase 3 fixes verified (`fullName`, `isInvitation`, `pending_invitation`, `id`, `tenantAuthority`).                                                                                                     |
| `TenantAuditLogsPage`, `TenantInvitationsPage`                         | `GET /audit-logs`, `GET /invitations`                | **Aligned:** Paginated (`data`, `total`), tenant-scoped, escaped `LIKE` search.                                                                                                                                      |

---

## 8. Database and Transaction Findings

- **Verified Strong Controls:** `tenants` `FOR UPDATE` in `createCompanyForTenantAdmin`; `tenant_admins` `FOR UPDATE` in `revokeTenantAdmin` + virtual `idx_tenant_admins_single_primary`; `role_assignments` `FOR UPDATE` in `assertNotLastCompanyAdmin`; `invitations` `FOR UPDATE` in `cancelCompanyInvitation`; atomic `userRepo.create(..., tx)` in `assignTenantAdmin` & `inviteUserToCompany`.
- **Schema & Transaction Gaps:**
  - `companies.tenantId` lacks a DB FK to `tenants.id`, and `(tenantId, code)` is a non-unique index (`idx_companies_code`) rather than a unique index (`schema.ts:44,77`).
  - `invitations` lacks a unique constraint on pending `(companyId, email)`; concurrent `inviteUserToCompany` / `inviteMember` lack `FOR UPDATE` (`F-02`).
  - `companyAdminService.acceptInvitation` (`companyAdmin.service.ts:542-590`) reads `inv` outside `tx` without `FOR UPDATE`, and `otpAuthService` swallows errors (`F-02`).
  - Pre-provisioned `active` `memberships` & `role_assignments` on invite are never revoked if an invitation expires (`F-02`).
  - Missing composite indexes: `audit_logs (tenant_id, created_at)` and `invitations (tenant_id, status, created_at)` (`F-11`).
  - Audit logs are written outside `db.transaction(...)` (risk of lost audit trail if post-commit write fails).

---

## 9. Business Workflow Verification Matrix

| #   | Workflow                          | Status      | Key Verified Finding / Gap                                                                                                           |
| --- | --------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Dashboard                         | **Partial** | `listMembers()` capped at 20 users (`F-03`); API errors silently swallowed (`F-12`).                                                 |
| 2   | Create & Manage Companies         | **Partial** | `CreateCompanyPage` hardcoded app fallback on error (`F-08`); `enabledModules: []` discrepancy (`F-10`).                             |
| 3   | Company Details                   | **Partial** | `companies.name` ignored by `updateCompanyProfile` (`F-07`); `listMembers()` capped at 20 (`F-03`).                                  |
| 4   | Departments & Locations           | **Pass**    | Canonical `organizationRouter` + `CompanyDepartmentsPage`/`CompanyLocationsPage` verified; minor `LIKE` wildcard on locations.       |
| 5   | Invite Tenant Member              | **Partial** | No `FOR UPDATE` lock (`F-02`); does not send invitation email (unlike `inviteUserToCompany`).                                        |
| 6   | Invite Company Member             | **Partial** | No `FOR UPDATE` lock (`F-02`); does not block `suspended` company (`F-01`).                                                          |
| 7   | Resend / Accept / Cancel / Revoke | **Partial** | Resend blocks `expired` invites; accept lacks `FOR UPDATE` + errors swallowed; expired invites keep active membership (`F-02`).      |
| 8   | Promote / Demote Admins           | **Pass**    | Self-demote & last-admin UI + `FOR UPDATE` backend guards verified (`user.status === 'active'` missing on `assignTenantAdmin`).      |
| 9   | Enable / Disable Apps             | **Pass**    | Ceiling enforced (`APP_NOT_ENTITLED_BY_TENANT`); `useToast()` + `refreshContext()`. _(Disable lacks confirmation modal.)_            |
| 10  | Audit Logs                        | **Pass**    | Server-side search, company filter, pagination (`total`), `Retry` button verified.                                                   |
| 11  | Tenant Branding                   | **Pass**    | Logo/banner upload/remove + context refresh verified. _(Remove lacks confirmation modal.)_                                           |
| 12  | Tenant Configuration              | **Pass**    | Displays capacity/entitlements/shortcuts cleanly.                                                                                    |
| 13  | Switch Company Context            | **Partial** | `CompanyContextResolver` handles 0/1/N companies, but double `TenantAdminProvider` mount causes duplicate `/context` calls (`F-03`). |
| 14  | Suspended Companies & Users       | **Fail**    | `inviteUserToCompany`, `assignExistingTenantUser`, `grantCompanyAccess`, and `inactive` status checks have bypasses (`F-01`).        |

---

## 10. Frontend Quality Findings

- **Double `RequireTenantAdminWorkspace` / `TenantAdminProvider` (`F-03`):** Mounted in both `AppRouter.tsx:185-199` and `tenantAdminRoutes.tsx:105-108`, plus `<RequireTenantAdmin>` on every leaf route.
- **`StatCard` (`StatCard.tsx`):** Semantic `<button type="button">`, `:focus-visible`, `<Skeleton>` loading, blue/teal/slate tokens (no purple). _Issues:_ button is not `disabled` during `loading={true}`; `.bezent-stat-card` class name collides with `design-system/styles/profile.css:271-409`.
- **Zero-CLS Gaps (`F-13`):** `TenantProfilePage`, `CompanyOrganizationStructurePage`, `CompanyLocationsPage`, `TenantBrandingSettingsPage`, `TenantConfigurationPage`, and `CompanyRolesOverviewTab` still use `<LoadingState>` instead of skeletons.
- **Silent Error Swallowing & Missing Retry (`F-12`):** `TenantAdminDashboardPage` and `CompanyOverviewPage` swallow errors silently; `CompanyLocationsPage`, `CompanyApplicationsPage`, and `TenantBrandingSettingsPage` lack `Retry` buttons on error `Alert`s.
- **Race Conditions (`F-14`):** Debounced searches in `TenantMembersPage`, `TenantInvitationsPage`, `TenantAuditLogsPage` do not use `AbortController`.
- **Accessibility:** `TenantProfilePage.tsx:639-645` uses `<Card onClick>` without `role="button"`/`tabIndex` and `window.location.href` hard reload; `CompanyOrganizationStructurePage` tree lacks arrow-key WAI-ARIA navigation.

---

## 11. Performance and Scalability Findings

- **N+1 Queries:** `listApplications` calls `isTenantEntitled` per module (`tenantAdmin.service.ts:1235`); `getCompanyApplications` calls `listApplications(tenantId)` (`line 1283`); `resolveRoleRowsOrThrow` queries `roles` in a loop (`lines 382-440`); `inviteMember` queries `companyRepo.findById` and `roleAssignments` in loops; `MediaService` updates previous assets sequentially.
- **Unbounded Queries (`F-06`):** `listCompanyMembersAndInvitations` (`tenantAdmin.repository.ts:548-702`) has no SQL `LIMIT`/pagination; `listTenantMembers` (`lines 294-361`) fetches all tenant memberships into memory and computes `total` via `.select({ id }).length` instead of `COUNT(*)`; `listCompanies` hardcodes `limit: 100`.
- **Search & Indexes (`F-11`):** Leading-wildcard `LIKE '%...%'` prevents index use; missing composite indexes on `audit_logs (tenant_id, created_at)` and `invitations (tenant_id, status, created_at)`.
- **Frontend Bundle:** Production build (`vite build`) emits chunk size warning (`index-B08oNtd4.js` `805.61 kB` / `185.18 kB` gzip).

---

## 12. Observability and Deployment Findings

- **Verified:** `helmet()`, `assertProductionAuthConfig()`, `trustProxy` fail-closed (`parseTrustProxy`), `GET /api/v1/health/ready` (`503` on DB down), DB URL credential redaction, stack traces gated to `development`, `AuditService.sanitizeMetadata()`, and CI pipeline (`.github/workflows/ci.yml` with `mysql:8.4`).
- **Gaps (`F-04`):**
  - No structured logger (`pino`/`winston`) or `x-request-id` correlation middleware.
  - `BackgroundWorkerRunner` (`backgroundWorker.runner.ts:95-97, 190-192, 209-211`) swallows batch errors with empty `catch {}`.
  - `main.ts:53-64` does not stop `leavePolicyLifecycleService` and `leaveJobsService` on `SIGINT`/`SIGTERM`.
  - `createSlidingWindowRateLimiter` is in-memory only (per-replica); `/auth/otp/request` relies on DB limits rather than Express IP rate-limit middleware.
  - Migrations (`0000`–`0063`) are forward-only with no automated rollback/deploy scripts.

---

## 13. Test Execution Report

All commands were executed on `2026-12-07` against the unmodified repository and local MySQL (`bezent_test`):

| Check                             | Exact Command                                                                                                                                            | Exit Code | Result Summary                                                                                    |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------- |
| Prettier                          | `npm run format:check`                                                                                                                                   | `0`       | All matched files use Prettier code style (`FORMAT_EXIT=0`).                                      |
| ESLint                            | `npm run lint`                                                                                                                                           | `0`       | `0` errors, `415` warnings (`LINT_EXIT=0`).                                                       |
| Typechecks                        | `npm run typecheck`                                                                                                                                      | `0`       | `@bezent/api` & `@bezent/web` `tsc --noEmit` passed (`TYPECHECK_EXIT=0`).                         |
| Production Build                  | `npm run build`                                                                                                                                          | `0`       | API `tsc` & Web `vite build` passed (`BUILD_EXIT=0`; 4 chunks > 500 kB warning, max `805.61 kB`). |
| Web Tenant Admin Tests            | `npm --workspace @bezent/web exec -- vitest run src/administration/tenant-admin/__tests__/ src/platform/auth/__tests__/workspaceShellIsolation.test.tsx` | `0`       | **10 passed (10) files, 151 passed (151) tests**, `0` failed, `0` skipped (`WEB_TEST_EXIT=0`).    |
| API Tenant Admin & Security Tests | `npm --workspace @bezent/api exec -- vitest run src/platform/__tests__/tenantAdmin.test.ts ... rateLimiterSecurity.test.ts` (11 files)                   | `0`       | **11 passed (11) files, 166 passed (166) tests**, `0` failed, `0` skipped (`API_TEST_EXIT=0`).    |

---

## 14. Prioritized Findings Register

### High Findings

- **F-01 | HIGH | Suspended & Inactive State Bypasses**
  - _Feature:_ Company Access & Tenant Admin Middleware (`tenantAdmin.middleware.ts:90`, `accessResolver.service.ts:79,85`, `tenantAdmin.service.ts:471-490, 900-906, 1385, 1514, 1718`)
  - _Evidence:_ `grantCompanyAccess` checks `X-Company-Id` in middleware vs `body.companyId` in service without `comp.status` check; `inviteUserToCompany` & `assignExistingTenantUser` omit `comp.status` checks; `requireTenantAdmin` & `accessResolverService` allow `inactive` entities; admin/role assignment skips `user.status === 'active'`.
  - _Scenario:_ Pass `X-Company-Id: <active>` with `body.companyId: <suspended>` to `POST /members/:userId/companies`, or assign a suspended user as `tenant_admin` then revoke the only active login-capable admin.
  - _Impact:_ Access granted on suspended companies; potential admin lockout via suspended admin accounts.
  - _Fix:_ Enforce `comp.status === 'active'` and `user.status === 'active'` inside service methods; block `inactive` companies/tenants in middleware/accessResolver; align `grantCompanyAccess` companyId resolution.
  - _Regression Test:_ Add `403 COMPANY_SUSPENDED` & `400 USER_NOT_ACTIVE` tests for `grantCompanyAccess`, `inviteUserToCompany`, `assignExistingTenantUser`, and `assignTenantAdmin`.

- **F-02 | HIGH | Invitation Concurrency, Acceptance Transaction & Expiry Lifecycle**
  - _Feature:_ Invitations (`tenantAdmin.service.ts:685-867, 1532-1674, 1867`, `companyAdmin.service.ts:542-590`, `otpAuth.service.ts:226-232`)
  - _Evidence:_ `inviteUserToCompany` & `inviteMember` check pending invites without `FOR UPDATE`; `acceptInvitation` reads `inv` outside `tx` without `FOR UPDATE`; `otpAuthService` swallows `acceptPendingInvitationsForEmail` errors; `resendCompanyInvitation` rejects `expired` invites; expired invites never revoke pre-provisioned `active` memberships.
  - _Scenario:_ Concurrent `inviteUserToCompany` calls create duplicate pending invites or `500` on `idx_users_email`; expired invitations leave pre-created `active` memberships usable via Email OTP.
  - _Impact:_ Duplicate invitations, silent OTP acceptance failures, and unauthorized access via expired invitations.
  - _Fix:_ Lock invitation rows with `FOR UPDATE` in `acceptInvitation`, `inviteUserToCompany`, and `inviteMember`; allow `resendCompanyInvitation` for `pending` and `expired` statuses; revoke/block pre-provisioned membership when invitation is expired or unaccepted; log acceptance failures.
  - _Regression Test:_ Concurrent invite race test, resend-expired-invitation test, and expired-invitation OTP denial test.

- **F-03 | HIGH | Double `TenantAdminProvider` Mount & 20-Member Count Cap**
  - _Feature:_ Navigation/Context & Overview Counts (`AppRouter.tsx:185-199`, `tenantAdminRoutes.tsx:105-108`, `TenantAdminDashboardPage.tsx:50`, `TenantProfilePage.tsx:176`, `CompanyOverviewPage.tsx:180`)
  - _Evidence:_ `<RequireTenantAdminWorkspace>` renders twice, firing duplicate `/context` calls; `listMembers()` defaults to `limit=20`, capping `members.length` and `companyAdmins` at 20.
  - _Scenario:_ Tenant with 35 members sees `"20"` users on Dashboard, Profile, and Company Overview.
  - _Impact:_ Doubled startup API load and inaccurate executive/admin counts on >20-user tenants.
  - _Fix:_ Remove duplicate `<RequireTenantAdminWorkspace>` wrapper in `AppRouter.tsx` or `tenantAdminRoutes.tsx`; use `listMembersPaged({ limit: 1 })` `total` (or dedicated summary counts from `/context`) for total counts.
  - _Regression Test:_ Test Dashboard/Profile/Overview with mocked `total: 35` returning accurate count `35` and single `/context` fetch.

- **F-04 | HIGH | Silent Worker Swallowing, Incomplete Shutdown & No Structured Logging**
  - _Feature:_ Operational Readiness (`backgroundWorker.runner.ts:95-97,190-192,209-211`, `main.ts:53-64`)
  - _Evidence:_ Empty `catch {}` in outbox/subscription/provisioning worker loops; `leavePolicyLifecycleService` & `leaveJobsService` not stopped in `shutdown()`; no structured logger or `x-request-id`.
  - _Scenario:_ Outbox email worker fails silently in production; graceful SIGTERM leaves leave schedulers running.
  - _Impact:_ Undetected email/provisioning failures and dirty shutdowns during deployments.
  - _Fix:_ Log worker exceptions with context, stop both leave services in `shutdown()`, and add structured request logging + `x-request-id`.
  - _Regression Test:_ Unit test worker error logging on batch failure.

- **F-05 | HIGH | Zero DOM/Interaction Frontend Tests & Silent DB-Skip in Backend Tests**
  - _Feature:_ Test Suite (`apps/web/src/administration/tenant-admin/__tests__/*.tsx`, `apps/api/src/platform/__tests__/tenantAdmin*.test.ts`)
  - _Evidence:_ All 9 web test files use `renderToStaticMarkup`; `beforeAll`-only DB guards in `tenantAdmin.test.ts` & `Phase2A/2B/2C`.
  - _Scenario:_ Runtime `useEffect`, form submit, and modal bugs pass CI unnoticed.
  - _Impact:_ High regression risk on UI changes.
  - _Fix:_ Add `@testing-library/react` + `jsdom` tests for core interactive flows; replace silent DB returns with `describe.skipIf(!isDatabaseConfigured)`.
  - _Regression Test:_ Interactive tests for `CompanyAccessPage`, `TenantMembersPage`, `CompanyApplicationsPage`, `EditCompanyDrawer`.

- **F-06 | HIGH | Unbounded `listCompanyMembersAndInvitations` Query**
  - _Feature:_ Company Access (`tenantAdmin.repository.ts:548-702`)
  - _Evidence:_ Loads all `memberships`, `roleAssignments`, and `invitations` for a company with no `LIMIT` and filters in-memory.
  - _Scenario:_ Large company (5,000+ users) causes slow responses and high memory spikes.
  - _Impact:_ Latency degradation / OOM risk at scale.
  - _Fix:_ Add SQL pagination (`limit`, `offset`, `COUNT(*)`) and DB-level filtering.
  - _Regression Test:_ Pagination & filter test on `GET /companies/:companyId/access/users`.

### Medium Findings

- **F-07 | MEDIUM | `EditCompanyDrawer` `name` Ignored & Logo Limit Mismatch:** `companyService.updateCompanyProfile` ignores `input.name`; drawer allows 2MB vs 1MB in `CreateCompanyPage`; `updateCompanyBranding` not exposed in drawer.
- **F-08 | MEDIUM | `CreateCompanyPage` Hardcoded Entitled Apps Fallback (`lines 290-327`):** Masks `listApplications()` failure with fake all-entitled apps. Show error + Retry instead.
- **F-09 | MEDIUM | `EditTenantProfileDrawer` Unpersisted Extended Fields:** 5 disabled fields (`industry`, `country`, `state`, `city`, `contactName`) remain in drawer UI.
- **F-10 | MEDIUM | `enabledModules: []` vs Default HRMS Enabled Discrepancy:** `companyRepository.enrichCompanies` returns `[]` while `getCompanyApplications` defaults `hrms` to `enabled`.
- **F-11 | MEDIUM | Missing Composite DB Indexes & N+1 Queries:** Missing `(tenant_id, created_at)` on `audit_logs` and `(tenant_id, status, created_at)` on `invitations`; N+1 loops in `listApplications`, `resolveRoleRowsOrThrow`, `inviteMember`, `MediaService`.
- **F-12 | MEDIUM | Silent Error Swallowing & Missing Retry Buttons:** `TenantAdminDashboardPage` & `CompanyOverviewPage` swallow errors; `CompanyLocationsPage`, `CompanyApplicationsPage`, `TenantBrandingSettingsPage` lack `Retry` buttons.
- **F-13 | MEDIUM | Zero-CLS `<LoadingState>` Usage on 6 Surfaces:** `TenantProfilePage`, `CompanyOrganizationStructurePage`, `CompanyLocationsPage`, `TenantBrandingSettingsPage`, `TenantConfigurationPage`, `CompanyRolesOverviewTab`.
- **F-14 | MEDIUM | Missing `AbortController` on Debounced Searches & `StatCard` Loading Disabled State:** `TenantMembersPage`, `TenantInvitationsPage`, `TenantAuditLogsPage` lack `AbortController`; `StatCard` `<button>` lacks `disabled={loading}`; `.bezent-stat-card` class collides with `profile.css`.

### Low Findings

- **F-15 | LOW |** `media.routes.ts:62` uses `Cache-Control: public` on authenticated assets; `workLocation.repository.ts:42` doesn't escape `LIKE` wildcards.
- **F-16 | LOW |** `TenantProfilePage` uses `window.location.href` & clickable `<Card>` without `role="button"`; `CompanyOrganizationStructurePage` lacks arrow-key tree nav; toast vs inline `<Alert>` inconsistency; dead files `TenantApplicationSetupPage.tsx` & `TenantCompanyContextBar.tsx`; `CreateCompanyPage` blob URL unmount cleanup; multi-replica in-memory rate limiter; Vite >500 kB chunk warning.

---

## 15. Blocked and Unverified Areas

- **Production Infrastructure & Runtime:** Live production SMTP/Resend delivery, cloud/S3 `FileStorageProvider` behavior, reverse-proxy `X-Forwarded-For` topology, MySQL backup/restore procedures, and multi-replica horizontal scaling could not be verified in the local environment.
- **Real Browser E2E / Visual Theme Testing:** No headless browser (Playwright/Cypress) or `jsdom` suite exists in the repository; light/dark theme contrast and responsive breakpoints were verified via CSS/token inspection rather than live browser rendering.

---

## 16. Prioritized Remediation Roadmap

### P0 — Critical Security & Data Integrity

_(None remaining in this category after Phase 0 & Phase 3 remediations; `F-01` & `F-02` below are High priority.)_

### P1 — High-Priority Production Blockers

1. **Fix State & Access Enforcement (`F-01`):**
   - _Files:_ `tenantAdmin.middleware.ts`, `accessResolver.service.ts`, `tenantAdmin.service.ts`, `tenantAdmin.controller.ts`
   - _Dependencies:_ None.
   - _Regression Tests:_ `403 COMPANY_SUSPENDED` / `400 USER_NOT_ACTIVE` / `403 TENANT_NOT_ACTIVE` across `grantCompanyAccess`, `inviteUserToCompany`, `assignExistingTenantUser`, `assignTenantAdmin`, `inactive` tenants/companies.
   - _Risk:_ Low (tightens invalid states; may reject legacy `inactive` entities if any rely on access).
   - _Acceptance Criteria:_ Zero mutations or access grants succeed on `suspended`, `inactive`, or `archived` companies/tenants/users.
2. **Harden Invitation Lifecycle & Concurrency (`F-02`):**
   - _Files:_ `tenantAdmin.service.ts`, `companyAdmin.service.ts`, `otpAuth.service.ts`, `db/schema.ts` (+ migration if adding pending unique index)
   - _Dependencies:_ Coordination with auth/OTP flow.
   - _Regression Tests:_ Concurrent invite race, `acceptInvitation` rollback atomicity, resend `expired` invitation, expired invite access denial.
   - _Risk:_ Medium (changes invitation expiry/acceptance behavior).
   - _Acceptance Criteria:_ Expired/cancelled invitations cannot grant OTP workspace access; resending expired invites succeeds; acceptance failures are logged.
3. **Eliminate Double Provider Mount & 20-Member Cap (`F-03`):**
   - _Files:_ `AppRouter.tsx`, `tenantAdminRoutes.tsx`, `TenantAdminDashboardPage.tsx`, `TenantProfilePage.tsx`, `CompanyOverviewPage.tsx`
   - _Dependencies:_ None.
   - _Regression Tests:_ Verify single `/context` call and accurate counts for >20 members.
   - _Risk:_ Low.
   - _Acceptance Criteria:_ 1 `/context` request per mount; Dashboard/Profile/Overview display exact `total` counts.
4. **Fix Worker Error Logging & Graceful Shutdown (`F-04`):**
   - _Files:_ `backgroundWorker.runner.ts`, `main.ts`, `createApp.ts`
   - _Dependencies:_ None.
   - _Regression Tests:_ Worker batch failure logging unit test.
   - _Risk:_ Low.
   - _Acceptance Criteria:_ No empty `catch {}` in workers; all background schedulers stop on `SIGTERM`; structured request IDs logged.
5. **Paginate `listCompanyMembersAndInvitations` (`F-06`):**
   - _Files:_ `tenantAdmin.repository.ts`, `tenantAdmin.controller.ts`, `CompanyAccessPage.tsx`
   - _Dependencies:_ Coordinated frontend/backend contract update.
   - _Regression Tests:_ Backend pagination/filter tests for `GET /companies/:id/access/users`.
   - _Risk:_ Low-Medium.
   - _Acceptance Criteria:_ Bounded SQL queries with `limit`/`offset` and `total`.

### P2 — Medium-Priority Reliability & Performance

- **P2-1 (`F-07`, `F-08`, `F-09`, `F-10`):** Fix `companyService.updateCompanyProfile` `name` handling + `2MB`/`1MB` logo consistency + `brandingMode` in `EditCompanyDrawer`; remove `CreateCompanyPage` hardcoded app fallback; clean up `EditTenantProfileDrawer` disabled fields; align `enabledModules` default HRMS behavior.
- **P2-2 (`F-11`):** Add composite indexes (`audit_logs (tenant_id, created_at)`, `invitations (tenant_id, status, created_at)`) and eliminate N+1 loops in `listApplications`, `resolveRoleRowsOrThrow`, `inviteMember`, `MediaService`.
- **P2-3 (`F-12`, `F-13`, `F-14`):** Surface errors + `Retry` buttons on Dashboard/Overview/Locations/Apps/Branding; replace remaining `<LoadingState>` with skeletons; add `AbortController` to debounced searches; disable `StatCard` while `loading`; rename `.bezent-stat-card` in `profile.css` to avoid collision.
- **P2-4 (`F-05`):** Introduce `@testing-library/react` + `jsdom` tests for interactive Tenant Admin flows and use `describe.skipIf(!isDatabaseConfigured)` in backend suites.

### P3 — Low-Priority Improvements

- Change `media.routes.ts` `Cache-Control` to `private`, escape `LIKE` in `workLocation.repository.ts`, replace `window.location.href` in `TenantProfilePage`, add arrow-key tree nav in `CompanyOrganizationStructurePage`, standardize `useToast()`, remove dead `TenantApplicationSetupPage.tsx` & `TenantCompanyContextBar.tsx`, and split large Vite chunks.

---

## 17. Final Production Readiness Verdict

**Verdict: NOT READY**

While the Tenant Admin module has clean architecture, solid core tenant isolation, and all 317 executed automated checks passing, **F-01 through F-06** represent verified high-priority gaps in suspended/inactive state enforcement, invitation concurrency/expiry lifecycle, context duplication, >20-member count accuracy, unbounded access queries, and worker observability. Complete the **P1** remediation items and verify them with regression tests before production deployment.
