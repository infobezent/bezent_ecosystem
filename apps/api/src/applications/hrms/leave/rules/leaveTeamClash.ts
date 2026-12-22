/** A leave request that could leave the same team short-handed. */
export interface TeamLeaveCandidate {
  employeeId: string;
  employeeName: string;
  reportingManagerId: string | null;
  departmentId: string | null;
  startDate: string;
  endDate: string;
  status: string;
}

export interface TeamMemberOnLeave {
  employeeName: string;
  startDate: string;
  endDate: string;
  /** False while their own request is still waiting for a decision. */
  approved: boolean;
}

export interface ClashSubject {
  employeeId: string;
  reportingManagerId: string | null;
  departmentId: string | null;
  startDate: string;
  endDate: string;
}

/**
 * Teammates are people with the same reporting manager; applicants without a manager
 * fall back to their department.
 */
function isTeammate(subject: ClashSubject, other: TeamLeaveCandidate): boolean {
  if (subject.reportingManagerId) return other.reportingManagerId === subject.reportingManagerId;
  return subject.departmentId !== null && other.departmentId === subject.departmentId;
}

/** Teammates whose leave overlaps the subject's dates, earliest first. */
export function findTeamClashes(
  subject: ClashSubject,
  candidates: TeamLeaveCandidate[],
): TeamMemberOnLeave[] {
  return candidates
    .filter(
      (c) =>
        c.employeeId !== subject.employeeId &&
        isTeammate(subject, c) &&
        c.startDate <= subject.endDate &&
        c.endDate >= subject.startDate,
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map((c) => ({
      employeeName: c.employeeName,
      startDate: c.startDate,
      endDate: c.endDate,
      approved: c.status !== 'pending',
    }));
}
