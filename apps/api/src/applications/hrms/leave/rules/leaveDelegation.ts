export interface DelegationWindow {
  delegatorEmployeeId: string;
  startDate: string;
  endDate: string;
  revokedAt: Date | null;
}

export const MAX_DELEGATION_DAYS = 90;

/** Delegations in force on `date`. */
export function activeOn<T extends DelegationWindow>(rows: T[], date: string): T[] {
  return rows.filter((r) => !r.revokedAt && r.startDate <= date && date <= r.endDate);
}

/** Returns the reason a new delegation is not allowed, or null. */
export function delegationProblem(input: {
  delegatorEmployeeId: string;
  delegateEmployeeId: string;
  startDate: string;
  endDate: string;
  today: string;
  /** Delegations the chosen delegate has already handed to someone else. */
  delegateDelegatesOnward: boolean;
}): string | null {
  if (input.delegatorEmployeeId === input.delegateEmployeeId) {
    return 'You cannot delegate to yourself.';
  }
  if (input.endDate < input.startDate) return 'The end date is before the start date.';
  if (input.endDate < input.today) return 'The delegation must end today or later.';
  const days = (Date.parse(input.endDate) - Date.parse(input.startDate)) / 86_400_000 + 1;
  if (days > MAX_DELEGATION_DAYS) {
    return `A delegation can last at most ${MAX_DELEGATION_DAYS} days.`;
  }
  if (input.delegateDelegatesOnward) {
    return 'That colleague has already delegated their approvals to someone else.';
  }
  return null;
}
