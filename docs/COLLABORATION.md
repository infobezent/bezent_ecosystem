# BEZENT — Team Collaboration Guide

> **4-person engineering team.** This document is the single reference
> for how we collaborate on the BEZENT monorepo. Keep it practical —
> not enterprise ceremony.

---

## 1. Branch Strategy

```text
main
  │  Stable baseline. Protected. Releases are tagged here.
  │
  └── develop
       │  Normal team integration branch. All feature work merges here first.
       │
       ├── feature/<scope>     New capability
       ├── fix/<scope>         Bug fix
       ├── refactor/<scope>    Code restructure (no behaviour change)
       ├── docs/<scope>        Documentation only
       ├── test/<scope>        Test additions/corrections
       └── chore/<scope>       Tooling, config, dependencies
```

**Normal development flow:**

```text
1. Branch off develop
   git switch develop
   git pull origin develop
   git switch -c feature/<scope>

2. Develop and commit locally

3. Open PR → target: develop

4. Pass CI + 1 review → squash merge into develop

5. When develop is stable → PR: develop → main → normal merge
```

Developers do **not** commit directly to main or develop.

---

## 2. Developer Ownership

Ownership = **primary reviewer + maintainer + conflict resolver** for that
area. It does not mean exclusive commit rights. Cross-domain work
(e.g. full-stack feature slices) is expected and done through PR review.
The split below is recorded in
[ADR-025](architecture/ADRs.md#adr-025) and AGENTS.md Article 20.

### Developer 1 — Platform & Architecture

**Primary areas:**

| Path                                                                 | Description                                                |
| -------------------------------------------------------------------- | ---------------------------------------------------------- |
| `apps/api/src/app/`                                                  | API bootstrap, server, middleware                          |
| `apps/api/src/db/`                                                   | Drizzle schema, migrations, connection                     |
| `apps/api/src/platform/`                                             | Auth, tenants, companies, users, RBAC, audit, AI, email    |
| `apps/api/src/administration/`                                       | Tenant administration backend                              |
| `apps/api/src/shared/`                                               | Shared backend utilities/types                             |
| `apps/web/src/administration/`                                       | Super-admin and tenant-admin consoles                      |
| `apps/{web,api}/src/applications/hrms/settings/`                     | HRMS Settings, frontend and backend                        |
| `apps/web/src/applications/hrms/{navigation,routes,api,components}/` | Shared HRMS wiring: nav catalog, routes, shared API client |
| `apps/api/src/applications/hrms/{routes,__tests__}/`                 | Shared HRMS API routes and cross-domain tests              |
| `.github/`                                                           | CI, CODEOWNERS, PR template                                |

Primary reviewer for **every** schema and migration change, whoever writes it.

### Developer 2 — HRMS People & Talent

**Primary areas** — each domain in both `apps/web/src/applications/hrms/`
and `apps/api/src/applications/hrms/` where it exists:

| Domain                                              | Notes                                  |
| --------------------------------------------------- | -------------------------------------- |
| `recruitment`, `onboarding`, `offboarding`          | Hiring and joining/leaving workflows   |
| `employees`, `employee-administration`, `workforce` | Employee records, directory, lifecycle |
| `records`, `documents`                              | Employee folders and documents         |
| `promotions`, `transfers`, `milestones`             | Lifecycle events                       |
| `overview`                                          | HRMS overview dashboard                |
| `ess`                                               | Shared with Developer 4 (see below)    |

**Future domains:** Performance · Learning · Career · Assets

### Developer 3 — Frontend Foundation & Shared Experience

**Primary areas:**

| Path                          | Description                                                     |
| ----------------------------- | --------------------------------------------------------------- |
| `apps/web/src/design-system/` | Design system (tokens, components, icons, HRMS module CSS)      |
| `apps/web/src/layouts/`       | AppShell, TopNav, LeftSidebar, RightRail, BottomBar             |
| `apps/web/src/platform/`      | Global search, notifications, approvals, tasks, calendar, notes |
| `apps/web/src/shared/`        | Shared frontend utilities, types, hooks                         |
| `apps/web/src/assets/`        | Images, fonts and other static assets                           |
| `apps/web/src/app/`           | Bootstrap, router, providers (shared with Developer 1)          |

**Future responsibility:**
App Shell evolution · Design System extensions · Global Search integration ·
Shared frontend services · Frontend build/tooling

### Developer 4 — HRMS Time & Pay

**Primary areas** — each domain in both `apps/web/src/applications/hrms/`
and `apps/api/src/applications/hrms/`:

| Domain       | Notes                                                  |
| ------------ | ------------------------------------------------------ |
| `attendance` | Attendance, regularization, overtime, comp-off         |
| `shifts`     | Shift definitions and rosters                          |
| `leave`      | Leave types, policies, balances, requests              |
| `ess`        | Attendance and leave screens (shared with Developer 2) |

**Future domains:** Timesheets · Payroll

### Developers 2 and 4 work full-stack

Developers 2 and 4 build their domains end to end, frontend and backend.
Backend work follows AGENTS.md Articles 13–15, schema and migration changes
are reviewed by Developer 1, and CSS/token changes by Developer 3.

---

## 3. Branch Naming Rules

Format: `<prefix>/<brief-kebab-scope>`

| Prefix      | Use for                              |
| ----------- | ------------------------------------ |
| `feature/`  | New capability                       |
| `fix/`      | Bug fix                              |
| `refactor/` | Restructure without behaviour change |
| `docs/`     | Documentation only                   |
| `test/`     | Test additions/corrections           |
| `chore/`    | Tooling, config, dependency updates  |

**Examples:**

```text
feature/onboarding-candidate-list
feature/onboarding-workflow
feature/organization-foundation
fix/search-keyboard-navigation
refactor/hrms-navigation
docs/onboarding-architecture
chore/update-vite
test/hrms-navigation-coverage
```

**Never include developer names in branch names.**

```text
# BAD
feature/mukesh-onboarding

# GOOD
feature/onboarding-workflow
```

---

## 4. Commit Convention

Use **Conventional Commits** style.

```text
<type>(<optional scope>): <short description>

[optional body]
```

**Allowed types:**

| Type       | Use for                              |
| ---------- | ------------------------------------ |
| `feat`     | New feature or capability            |
| `fix`      | Bug fix                              |
| `refactor` | Restructure without behaviour change |
| `docs`     | Documentation only                   |
| `test`     | Adding or fixing tests               |
| `chore`    | Tooling, config, dependency changes  |
| `build`    | Build system changes                 |
| `ci`       | CI/CD configuration changes          |

**Good examples:**

```text
feat(onboarding): add candidate checklist component
feat(api): add organization endpoint
fix(search): correct keyboard navigation on mobile
refactor(hrms): simplify route registration
docs(architecture): document tenant boundary rules
chore(deps): update vite to 6.5
test(taskUtils): add edge cases for overdue detection
```

**Avoid:**

- `update` / `changes` / `final` / `fix stuff` / `misc`
- One giant commit covering multiple unrelated concerns
- Committing unrelated whitespace/formatting in the same commit as logic

---

## 5. Pull Request Workflow

### Opening a PR

1. Push your branch to origin
2. Open PR on GitHub
3. **Target:** `develop` (not `main`) for all feature work
4. Fill in the PR template completely

### PR Checklist (must pass before merge)

All CI checks must be green:

```bash
npm run lint
npm run format:check
npm run typecheck
npm run test       # must be 43+ passing
npm run build
```

### What a Good PR Looks Like

- Focused on **one logical change**
- Self-contained — CI passes on its own
- Includes screenshots for any visual change
- Notes any API/DB/architecture impact
- Reasonable size — reviewers can read it in one session

### Avoid Mixing in One PR

- UI redesign + database migration
- Backend refactor + unrelated cleanup
- Multiple unrelated features

Unless the changes are technically inseparable, keep them separate.

---

## 6. Review Rules

**Minimum:** 1 teammate review before merging into develop.

For changes to **high-ownership areas**, prefer review from the primary owner:

| Area                                                                          | Preferred reviewer |
| ----------------------------------------------------------------------------- | ------------------ |
| `design-system/`, `layouts/`, `platform/` (web), HRMS module CSS              | Developer 3        |
| `apps/api/` platform, `db/` schema/migrations, auth/RBAC, HRMS Settings       | Developer 1        |
| HRMS People & Talent domains (recruitment, onboarding, employees, workforce…) | Developer 2        |
| HRMS Time & Pay domains (attendance, shifts, leave)                           | Developer 4        |
| `ess/`                                                                        | Developer 2 or 4   |

For develop → main PRs:

- Require team review + all CI checks passing
- Author should not self-merge

Reviewers: focus on logic correctness, architecture alignment, and
test coverage — not style (that is what Prettier/ESLint are for).

---

## 7. Merge Strategy

| PR direction          | Strategy                           | Reason                                                                          |
| --------------------- | ---------------------------------- | ------------------------------------------------------------------------------- |
| `feature/*` → develop | **Squash merge**                   | Feature branches contain WIP commits; develop receives one clean logical commit |
| develop → main        | **Merge commit** (normal PR merge) | Preserves a clear integration boundary in main history                          |

**Never:**

- Force push main or develop after collaboration begins
- Rewrite shared branch history
- Merge directly without a PR (except Phase 4 bootstrap, now complete)

---

## 8. Shared-File Conflict Policy

Some files are touched by more than one owner. Extra care applies.

**High-conflict shared files:**

| File / Path                                  | Why shared                        |
| -------------------------------------------- | --------------------------------- |
| `apps/web/src/app/router/`                   | All features add routes           |
| `apps/web/src/app/router/ShellLayout.tsx`    | Global layout wiring              |
| `apps/web/src/applications/hrms/navigation/` | HRMS nav catalog                  |
| `apps/web/src/applications/hrms/routes/`     | HRMS route table                  |
| `apps/web/src/applications/hrms/ess/`        | Shared by Developers 2 and 4      |
| `apps/api/src/app/`                          | API server / middleware bootstrap |
| `apps/api/src/db/schema*`                    | Database schema                   |
| `apps/web/src/design-system/tokens/`         | Global CSS tokens                 |
| `apps/web/src/design-system/icons/`          | Icon system                       |
| `package.json` / `package-lock.json`         | Dependency management             |
| `tsconfig.json`                              | TypeScript config                 |

**Rules before editing shared files:**

1. **Mention it** — note the change in your task/issue/PR description
2. **Coordinate** — avoid two developers making simultaneous structural edits
3. **Primary owner review** — the owner of that area reviews the change
4. **Pull latest develop** before starting major shared-file work

**When resolving conflicts:**

Do **not** blindly choose ours or theirs. Read both sides, understand
the intent, and merge intentionally. If uncertain, ask before merging.

---

## 9. Database Migration Policy

> **Database implementation has not begun.** These rules apply when it does.

- All schema changes go through **Drizzle migrations**
  (`apps/api/src/db/migrations/`)
- Migrations must be **committed** — never apply schema changes without one
- **Never manually alter** a shared/production schema
- **Never edit** another developer's already-applied migration — create a
  new migration for subsequent changes
- DB naming conventions must remain consistent (snake_case, plural tables)
- Every tenant-scoped table must carry an explicit `tenant_id`
- Developer 1 is primary reviewer for all schema changes

---

## 10. Design System Policy

- Applications **consume** design-system components — they do not define
  competing styles, color palettes, or icon systems
- `design-system/` must **not** import application-specific code
- Do not add one-off application styling into global tokens
- Do not duplicate an existing primitive — search `design-system/components`
  before creating any Button/Input/Badge/Tooltip-like element
- **No inline CSS** — enforced by ESLint (`no-restricted-syntax` on the JSX
  `style` attribute)
- All visual/token changes require **Developer 3 review**
- Icon additions go into `design-system/icons/definitions/` — never inside
  an application
- See `docs/architecture/DESIGN-SYSTEM.md` and `docs/architecture/UI-RULES.md`
  for full rules

---

## 11. Definition of Done

A feature is **done** when:

- [ ] Implementation matches the agreed scope
- [ ] All existing tests pass (`npm run test` — 43+ green)
- [ ] New code is covered by appropriate tests
- [ ] `npm run lint`, `format:check`, `typecheck`, `build` all pass
- [ ] PR template filled in (including UI screenshots if applicable)
- [ ] At least 1 reviewer approved
- [ ] Squash merged into develop
- [ ] No regressions on develop after merge

---

## 12. Emergency / Hotfix Workflow

For a critical production fix that cannot wait for develop:

```text
1. Branch off main directly:
   git switch -c fix/critical-<scope> main

2. Apply the minimal fix

3. PR → main (with explicit team acknowledgement)
   Require at least 1 review

4. After merge to main, immediately merge main back into develop
   to keep both branches in sync:
   git switch develop
   git merge main
   git push origin develop
```

Hotfix branches are **not** a shortcut for normal features. They must be
genuinely urgent and minimal.

---

## 13. CODEOWNERS

`.github/CODEOWNERS` is active. GitHub will automatically request reviews
from the assigned owners whenever a PR touches their area.

**Confirmed GitHub usernames:**

| Developer   | GitHub username           | Primary area                            |
| ----------- | ------------------------- | --------------------------------------- |
| Developer 1 | `@mukeshm2002`            | Platform & Architecture                 |
| Developer 2 | `@Soundhranayaki1`        | HRMS People & Talent                    |
| Developer 3 | `@sabinrahul`             | Frontend Foundation & Shared Experience |
| Developer 4 | `@<dev4-github-username>` | HRMS Time & Pay                         |

**Active ownership mapping (`.github/CODEOWNERS`):**

| Path                                                                                                                                                                                            | Owners                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `/.github/`                                                                                                                                                                                     | `@mukeshm2002`                                                            |
| `/docs/`, `/AGENTS.md`, `/CLAUDE.md`                                                                                                                                                            | `@mukeshm2002` `@Soundhranayaki1` `@sabinrahul` `@<dev4-github-username>` |
| `/apps/api/` (everything not listed below)                                                                                                                                                      | `@mukeshm2002`                                                            |
| `/apps/web/src/administration/`                                                                                                                                                                 | `@mukeshm2002`                                                            |
| `/apps/web/src/applications/hrms/` (shared wiring and anything not listed below)                                                                                                                | `@mukeshm2002`                                                            |
| `/apps/{web,api}/src/applications/hrms/settings/`                                                                                                                                               | `@mukeshm2002`                                                            |
| `/apps/web/src/{design-system,layouts,platform,shared,assets}/`                                                                                                                                 | `@sabinrahul`                                                             |
| `/apps/web/src/app/`                                                                                                                                                                            | `@mukeshm2002` `@sabinrahul`                                              |
| HRMS `recruitment`, `onboarding`, `offboarding`, `employees`, `employee-administration`, `workforce`, `records`, `documents`, `promotions`, `transfers`, `milestones`, `overview` (web and api) | `@Soundhranayaki1`                                                        |
| HRMS `attendance`, `shifts`, `leave` (web and api)                                                                                                                                              | `@<dev4-github-username>`                                                 |
| HRMS `ess` (web and api)                                                                                                                                                                        | `@Soundhranayaki1` `@<dev4-github-username>`                              |

**Precedence note:** CODEOWNERS uses last-match wins. Rules in `.github/CODEOWNERS`
are ordered from general to specific so that specific paths (e.g. `hrms/leave/`)
take precedence over broader ones (e.g. `hrms/` or `apps/api/`).

---

## 14. GitHub Branch Protection — Manual Setup Required

Branch protection rules **cannot be configured from the local CLI**. Apply
the following settings in GitHub UI:

**GitHub → Settings → Branches → Add ruleset**

### main

| Setting                                             | Value                               |
| --------------------------------------------------- | ----------------------------------- |
| Require a pull request before merging               | ✅                                  |
| Required approvals                                  | 1                                   |
| Dismiss stale approvals when new commits are pushed | ✅                                  |
| Require status checks to pass                       | ✅                                  |
| Required check name                                 | `verify` _(the job name in ci.yml)_ |
| Require branch to be up to date                     | ✅                                  |
| Block force pushes                                  | ✅                                  |
| Block branch deletion                               | ✅                                  |

### develop

| Setting                               | Value    |
| ------------------------------------- | -------- |
| Require a pull request before merging | ✅       |
| Required approvals                    | 1        |
| Require status checks to pass         | ✅       |
| Required check name                   | `verify` |
| Block force pushes                    | ✅       |
| Block branch deletion                 | ✅       |

---

## 15. Team Access — Pending

Collaborator invitations have **not** been sent automatically (no GitHub
usernames confirmed).

**Recommended repository role for each developer:** Write

The repository owner retains Admin or Maintain as appropriate.

To invite collaborators:
**GitHub → Settings → Collaborators → Add people**

---

## 16. Getting Started (New Developer Checklist)

```bash
# Clone the repository
git clone https://github.com/infobezent/bezent_ecosystem.git
cd bezent_ecosystem

# Install all dependencies (npm workspaces)
npm install

# Copy environment template
cp .env.example .env
# Fill in DB_HOST, DB_USER, DB_PASSWORD, DB_NAME

# Verify everything passes
npm run lint
npm run format:check
npm run typecheck
npm run test
npm run build

# Start development
npm run dev
```

Read before writing any code:

1. `AGENTS.md` — the engineering constitution (mandatory)
2. `docs/architecture/README.md` — phase roadmap and scope
3. The doc(s) in `docs/architecture/` for your area (per AGENTS.md Article 2)
