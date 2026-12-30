import type { AiRecordAnswer } from '../../../../platform/ai/records/aiRecords.js';
import type { LeaveBalanceSummary } from '../types/leave.types.js';
import { leaveService, type LeaveService } from './leave.service.js';

/**
 * The only words a balance question may contain. Anything else, such as a
 * colleague's name or "import", means the question may be about something other
 * than the caller's own balance, so it is not answered from records here.
 */
const BALANCE_QUESTION_WORDS = new Set(
  (
    'i my me do does have has is are was what whats s how many much the a of in for to can ' +
    'show check see tell know want please now still currently this year day days total ' +
    'leave leaves balance balances left remaining available ' +
    'casual sick earned annual privilege paid comp off'
  ).split(' '),
);

/** Whether the question asks only for the caller's own leave balance. */
export function asksOwnLeaveBalance(question: string): boolean {
  const words = question.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  if (!words.every((w) => BALANCE_QUESTION_WORDS.has(w))) return false;
  const text = words.join(' ');
  if (!/\b(leaves?|comp off)\b/.test(text)) return false;
  return /\b(balances?|left|remaining|available|how (many|much))\b/.test(text);
}

const number = (days: number) => String(Math.round(days * 100) / 100);
const dayCount = (days: number) => `${number(days)} ${days === 1 ? 'day' : 'days'}`;

function describeBalance(balance: LeaveBalanceSummary, tanglish: boolean): string {
  const { leaveTypeName: name, availableDays, totalDays, usedDays, pendingDays } = balance;
  if (availableDays === null || totalDays === null) {
    return tanglish
      ? `${name}: limit illa, ${dayCount(usedDays)} use panniyaachu`
      : `${name}: no fixed limit, ${dayCount(usedDays)} used`;
  }
  const waiting =
    pendingDays > 0
      ? tanglish
        ? `, ${number(pendingDays)} approval-ku wait pannudhu`
        : `, ${number(pendingDays)} waiting for approval`
      : '';
  return tanglish
    ? `${name}: ${dayCount(availableDays)} irukku (${number(totalDays)}-la ${number(usedDays)} use panniyaachu${waiting})`
    : `${name}: ${dayCount(availableDays)} left (${number(usedDays)} of ${number(totalDays)} used${waiting})`;
}

/** Answers "how much leave do I have left?" with the balances the Leave page shows. */
export function createLeaveBalanceAiRecord(
  leave: Pick<LeaveService, 'getWorkspace'> = leaveService,
): AiRecordAnswer {
  return {
    id: 'my_leave_balance',
    description: "The signed-in person's own leave balance: days left, used and waiting.",
    action: {
      id: 'ess_leave_balance',
      label: 'Open my leave',
      path: '/ess/leave',
      workspace: 'ess',
      anyPermission: ['ess.leave.view'],
    },
    asks: asksOwnLeaveBalance,
    async answer({ tenantId, companyId, employeeId }, { tanglish }) {
      const { balances, cycle } = await leave.getWorkspace(tenantId, companyId, employeeId);
      if (balances.length === 0) {
        return tanglish
          ? 'Ungalukku innum leave types set pannala. HR kitta kelunga.'
          : 'No leave types are set up for you yet. Ask your HR team.';
      }
      const heading = tanglish
        ? `Unga leave balance (${cycle.label}):`
        : `Your leave balance (${cycle.label}):`;
      return [heading, ...balances.map((b) => describeBalance(b, tanglish))].join('\n');
    },
  };
}
