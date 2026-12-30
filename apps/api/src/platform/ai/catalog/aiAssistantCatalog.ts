import type { WorkspaceId } from '../../access/catalog/accessCatalog.js';

/**
 * Declarative knowledge for the BEZENT AI Assistant (ADR-022).
 *
 * Metadata only: topic keywords, capability summaries, guidance text and
 * navigation shortcuts keyed by permission ids from the platform access
 * catalog. Nothing here imports a business application, reads records or
 * holds tenant/company data — the assistant engine
 * (`service/aiAssistant.service.ts`) stays domain-neutral and decides what a
 * caller may see from their effective permissions and workspaces only.
 */

export type AiAssistantTopicId =
  'employee_import' | 'leave' | 'attendance' | 'ai_settings' | 'navigation';

/** How the assistant is answering for the current company (from company AI settings). */
export type AiAssistantMode = 'strict_local' | 'local_no_key' | 'gemini';

export interface AiAssistantActionDefinition {
  /** Stable id; the only handle an external model may use to pick an action. */
  id: string;
  label: string;
  /** Web route the action opens. */
  path: string;
  /** Workspace the destination belongs to; the caller must hold it. */
  workspace: WorkspaceId;
  /**
   * The caller must hold at least one of these (aliases honoured). Empty means
   * the workspace alone grants it (e.g. a workspace's own dashboard).
   */
  anyPermission: readonly string[];
  /**
   * Further requirements, all of which must be met, each by holding at least
   * one of its permissions (navigation pages, ADR-023).
   */
  permissionGroups?: readonly (readonly string[])[];
}

export interface AiAssistantAnswerContext {
  /** The topic's actions this caller may open. */
  allowed: (actionId: string) => boolean;
  workspaces: readonly WorkspaceId[];
  mode: AiAssistantMode;
}

export interface AiAssistantTopicDefinition {
  id: AiAssistantTopicId;
  /** One-line capability summary; the only topic text shared with an external model. */
  capability: string;
  /** Lower-case words/phrases matched against the normalized question. */
  keywords: readonly string[];
  actions: readonly AiAssistantActionDefinition[];
  /**
   * True when every caller may get an explanation (e.g. AI status, their own
   * workspaces). Otherwise the topic counts as available to a caller only when
   * they can open at least one of its actions.
   */
  informational?: boolean;
  /** Deterministic local answer for this caller. */
  answer: (ctx: AiAssistantAnswerContext) => string;
}

export const AI_SETTINGS_LOCATION = 'Settings → Workforce → AI & Import';

const SETTINGS_PERMISSIONS = ['hrms.settings.view', 'hrms.settings.manage'] as const;

const AI_SETTINGS_ACTION: AiAssistantActionDefinition = {
  id: 'open_ai_settings',
  label: 'Open AI & Import settings',
  path: '/hrms/settings?module=workforce&tab=ai-config',
  workspace: 'hrms',
  anyPermission: SETTINGS_PERMISSIONS,
};

function formatBulletSection(heading: string, items: string[]): string {
  const first = items[0];
  if (!first) return '';
  return items.length === 1 ? first.replace(/^- /, '') : `### ${heading}\n${items.join('\n')}`;
}

export const WORKSPACE_LABELS: Record<WorkspaceId, string> = {
  super_admin: 'Platform administration',
  company_admin: 'Company administration',
  hrms: 'HRMS',
  ess: 'Employee Self-Service',
};

const EMPLOYEE_IMPORT_TOPIC: AiAssistantTopicDefinition = {
  id: 'employee_import',
  capability: 'Bulk-import employees from an .xlsx or .csv spreadsheet (HRMS).',
  keywords: [
    'import',
    'imports',
    'importing',
    'bulk',
    'upload',
    'spreadsheet',
    'excel',
    'xlsx',
    'csv',
    'template',
    'import employees',
  ],
  actions: [
    {
      id: 'open_employee_import',
      label: 'Open employee import',
      path: '/hrms/workforce/employees/import',
      workspace: 'hrms',
      anyPermission: ['hrms.employees.create'],
    },
    {
      id: 'open_import_history',
      label: 'View import history',
      path: '/hrms/workforce/employees/import/history',
      workspace: 'hrms',
      anyPermission: ['hrms.employees.view'],
    },
    AI_SETTINGS_ACTION,
  ],
  answer: ({ allowed }) => {
    if (!allowed('open_employee_import') && !allowed('open_import_history')) {
      return 'Employee import is available to HR users who can create employees. Your current role in this company does not include that permission — ask your HR administrator if you need it.';
    }
    const steps: string[] = [];
    if (allowed('open_employee_import')) {
      steps.push(
        '1. Open ==Employee import==, download the template or use your own `.xlsx`/`.csv` file, and upload it.',
      );
    }
    steps.push(
      `${steps.length + 1}. **Smart import** finds the header row automatically (even below a title block), maps common headers such as \`Employee Name\` and \`Email (login)\`, and converts \`DD-MM-YYYY\` dates.`,
    );
    steps.push(
      `${steps.length + 1}. **Validate first** — ==rows with problems are flagged before anything is saved==.`,
    );
    return `${steps.join('\n')}\n\n> **Privacy note:** Cell values never leave BEZENT — only column headers are ever shared with an AI provider, and only when strict local-only mode is off.`;
  },
};

const LEAVE_TOPIC: AiAssistantTopicDefinition = {
  id: 'leave',
  capability: 'Apply for and track leave, and manage leave requests, balances and policies.',
  keywords: [
    'leave',
    'leaves',
    'time off',
    'timeoff',
    'vacation',
    'holiday',
    'holidays',
    'pto',
    'sick',
    'absence',
    'leave balance',
    'apply for leave',
  ],
  actions: [
    {
      id: 'ess_apply_leave',
      label: 'Apply for leave',
      path: '/ess/leave',
      workspace: 'ess',
      anyPermission: ['ess.leave.apply'],
    },
    {
      id: 'ess_leave_calendar',
      label: 'My leave calendar',
      path: '/ess/leave/calendar',
      workspace: 'ess',
      anyPermission: ['ess.leave.view'],
    },
    {
      id: 'hrms_leave_overview',
      label: 'Leave overview',
      path: '/hrms/leave/overview',
      workspace: 'hrms',
      anyPermission: ['hrms.leave.view'],
    },
    {
      id: 'hrms_leave_requests',
      label: 'Review leave requests',
      path: '/hrms/leave/requests',
      workspace: 'hrms',
      anyPermission: ['hrms.leave.approve'],
    },
    {
      id: 'hrms_leave_settings',
      label: 'Leave settings',
      path: '/hrms/settings?module=leave',
      workspace: 'hrms',
      anyPermission: SETTINGS_PERMISSIONS,
    },
  ],
  answer: ({ allowed }) => {
    const items = [
      allowed('ess_apply_leave') &&
        '- ==Apply for leave== — To request time off, open Apply for leave, pick the leave type and dates, and submit. Follow its status and remaining balance on the same page.',
      !allowed('ess_apply_leave') &&
        allowed('ess_leave_calendar') &&
        '- ==My leave calendar== — You can see your leave and balances under My leave calendar.',
      allowed('hrms_leave_overview') &&
        '- **Leave overview** — Shows requests and balances across your workforce.',
      allowed('hrms_leave_requests') &&
        '- **Pending approvals** — Requests needing your decision are under Leave → Requests.',
      allowed('hrms_leave_settings') &&
        '- **Configuration** — Leave types and policies live in Settings → Leave.',
    ].filter((p): p is string => Boolean(p));
    if (items.length === 0) {
      return 'Leave is not available with your current access in this company. Ask your administrator if you think this is wrong.';
    }
    return formatBulletSection('Leave & Time Off', items);
  },
};

const ATTENDANCE_TOPIC: AiAssistantTopicDefinition = {
  id: 'attendance',
  capability:
    'Check in/out, fix missing punches through regularization, and review attendance, on-duty, overtime and comp-off requests.',
  keywords: [
    'attendance',
    'check in',
    'checkin',
    'check out',
    'clock in',
    'clock out',
    'punch',
    'punches',
    'missing punch',
    'regularization',
    'regularisation',
    'regularize',
    'regularise',
    'late',
    'overtime',
    'comp off',
    'compoff',
    'on duty',
  ],
  actions: [
    {
      id: 'ess_attendance',
      label: 'Open my attendance',
      path: '/ess/attendance',
      workspace: 'ess',
      anyPermission: ['ess.attendance.view', 'ess.attendance.mark'],
    },
    {
      id: 'hrms_attendance_overview',
      label: 'Attendance overview',
      path: '/hrms/attendance/overview',
      workspace: 'hrms',
      anyPermission: ['hrms.attendance.view'],
    },
    {
      id: 'hrms_attendance_requests',
      label: 'Attendance requests',
      path: '/hrms/attendance/regularization',
      workspace: 'hrms',
      anyPermission: ['hrms.attendance.regularize'],
    },
    {
      id: 'hrms_attendance_settings',
      label: 'Attendance settings',
      path: '/hrms/settings?module=attendance',
      workspace: 'hrms',
      anyPermission: SETTINGS_PERMISSIONS,
    },
  ],
  answer: ({ allowed }) => {
    const items = [
      allowed('ess_attendance') &&
        '- ==My attendance== — Check in and out daily. If a punch is missing or wrong, raise a **regularization request** there for approval.',
      allowed('hrms_attendance_overview') &&
        "- **Attendance overview** — Shows today's check-ins, late arrivals and exceptions across your workforce.",
      allowed('hrms_attendance_requests') &&
        '- **Requests queue** — Review regularization, on-duty, overtime and comp-off requests under Attendance → Requests.',
      allowed('hrms_attendance_settings') &&
        '- **Configuration** — Attendance policies live in Settings → Attendance.',
    ].filter((p): p is string => Boolean(p));
    if (items.length === 0) {
      return 'Attendance is not available with your current access in this company. Ask your administrator if you think this is wrong.';
    }
    return formatBulletSection('Attendance & Punches', items);
  },
};

const AI_SETTINGS_TOPIC: AiAssistantTopicDefinition = {
  id: 'ai_settings',
  capability: 'Explain whether BEZENT AI is on and how it treats company data.',
  informational: true,
  keywords: [
    'ai',
    'bezent ai',
    'gemini',
    'llm',
    'api key',
    'strict',
    'local only',
    'privacy',
    'ai settings',
    'ai enabled',
  ],
  actions: [AI_SETTINGS_ACTION],
  answer: ({ allowed, mode }) => {
    const status =
      mode === 'strict_local'
        ? 'BEZENT AI is on in ==strict local-only== mode: answers are computed on BEZENT servers from your access rights, and **nothing is sent to an external AI provider**.'
        : mode === 'local_no_key'
          ? 'BEZENT AI is on, but ==no Gemini API key== is configured, so answers are computed locally on BEZENT servers.'
          : 'BEZENT AI is on and ==may use Google Gemini== for general questions.\n\n> **Privacy protection:** Only your question, the last few messages of the conversation (emails and numbers masked) and the list of areas you can open are shared — never employee records, salaries, bank details, emails or company data.';
    return [
      status,
      allowed(AI_SETTINGS_ACTION.id)
        ? `Administrators can change this in ${AI_SETTINGS_LOCATION}.`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  },
};

const NAVIGATION_TOPIC: AiAssistantTopicDefinition = {
  id: 'navigation',
  capability: 'Find and open the BEZENT workspaces the user has access to.',
  informational: true,
  keywords: [
    'navigate',
    'navigation',
    'go to',
    'where',
    'workspace',
    'workspaces',
    'dashboard',
    'menu',
    'what can i do',
    'help',
  ],
  actions: [
    {
      id: 'open_hrms',
      label: 'Open HRMS dashboard',
      path: '/hrms/dashboard',
      workspace: 'hrms',
      anyPermission: [],
    },
    {
      id: 'open_ess',
      label: 'Open my self-service',
      path: '/ess/dashboard',
      workspace: 'ess',
      anyPermission: [],
    },
    {
      id: 'open_company_admin',
      label: 'Open company administration',
      path: '/company-admin/dashboard',
      workspace: 'company_admin',
      anyPermission: [],
    },
  ],
  answer: ({ workspaces }) => {
    const names = workspaces
      .filter((w) => w !== 'super_admin')
      .map((w) => WORKSPACE_LABELS[w])
      .filter(Boolean);
    if (names.length === 0) {
      return 'Your account does not have a workspace in this company yet. Ask your administrator to assign you a role.';
    }
    return `With your current access you can open: ${names.join(', ')}. Ask me where to find any page, or how employee import, leave, attendance and AI settings work.`;
  },
};

/**
 * Topics in match priority order: on a keyword-score tie the earlier topic
 * wins, and `navigation` (last) is also the answer when nothing matches.
 */
export const AI_ASSISTANT_TOPICS: readonly AiAssistantTopicDefinition[] = [
  EMPLOYEE_IMPORT_TOPIC,
  LEAVE_TOPIC,
  ATTENDANCE_TOPIC,
  AI_SETTINGS_TOPIC,
  NAVIGATION_TOPIC,
];

export const AI_ASSISTANT_FALLBACK_TOPIC_ID: AiAssistantTopicId = 'navigation';

export { AI_SETTINGS_ACTION };
