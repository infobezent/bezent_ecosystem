export type LeaveSplitSession = 'first_half' | 'second_half';

export interface LeaveSplitPart {
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  session: LeaveSplitSession | null;
  days: number;
  paid: boolean;
}

/** Chargeable days the server counts for a range (or half a date) of one leave type. */
export type CountLeaveDays = (
  leaveTypeId: string,
  startDate: string,
  endDate: string,
  session?: LeaveSplitSession,
) => Promise<number>;

const toUtc = (iso: string) => new Date(`${iso}T00:00:00Z`);
const addDays = (iso: string, days: number) => {
  const date = toUtc(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/**
 * Splits a range that exceeds the balance into the requests to send: the leading dates that still
 * fit stay on the chosen type (with half a day where it allows that), the rest go to Loss of Pay.
 * Null when there is no shortfall or nothing fits the chosen type.
 */
export async function findLeaveSplit(input: {
  leaveTypeId: string;
  unpaidTypeId: string;
  startDate: string;
  endDate: string;
  usableDays: number;
  allowHalfDay?: boolean;
  countDays: CountLeaveDays;
}): Promise<LeaveSplitPart[] | null> {
  const { leaveTypeId, unpaidTypeId, startDate, endDate, usableDays, countDays } = input;
  const span = Math.round((toUtc(endDate).getTime() - toUtc(startDate).getTime()) / 86_400_000);
  // Loss of Pay has no quota or limits, so it tells whether a range has any chargeable day at all.
  const unpaidDays = (from: string, to: string) => countDays(unpaidTypeId, from, to).catch(() => 0);
  // Only a shortfall is split; other refusals (notice, clashes) are not worked around.
  if ((await unpaidDays(startDate, endDate)) <= usableDays) return null;
  // A refusal for a range with working days (a yearly or per-request limit) means it does not fit.
  const paidDays = (to: string) =>
    countDays(leaveTypeId, startDate, to).catch(async () =>
      (await unpaidDays(startDate, to)) === 0 ? 0 : Infinity,
    );

  const part = (
    paid: boolean,
    from: string,
    to: string,
    days: number,
    session: LeaveSplitSession | null = null,
  ): LeaveSplitPart => ({
    leaveTypeId: paid ? leaveTypeId : unpaidTypeId,
    startDate: from,
    endDate: to,
    session,
    days,
    paid,
  });

  let low = 0;
  let high = span - 1;
  let whole: LeaveSplitPart | null = null;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const to = addDays(startDate, middle);
    const days = await paidDays(to);
    if (days <= usableDays) {
      if (days > 0) whole = part(true, startDate, to, days);
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  const parts = whole ? [whole] : [];
  let from = whole ? addDays(whole.endDate, 1) : startDate;

  // Half a day of balance left over can still be used on the next working date.
  if (input.allowHalfDay && usableDays - (whole?.days ?? 0) >= 0.5) {
    let date = from;
    while (date <= endDate && (await unpaidDays(date, date)) === 0) date = addDays(date, 1);
    if (date <= endDate) {
      const half = (type: string, session: LeaveSplitSession) =>
        countDays(type, date, date, session).catch(() => 0);
      const [morning, afternoon] = await Promise.all([
        half(leaveTypeId, 'first_half'),
        half(unpaidTypeId, 'second_half'),
      ]);
      if (morning > 0 && afternoon > 0) {
        parts.push(part(true, date, date, morning, 'first_half'));
        parts.push(part(false, date, date, afternoon, 'second_half'));
        from = addDays(date, 1);
      }
    }
  }

  if (!parts.some((p) => p.paid)) return null;
  if (from <= endDate) {
    const days = await unpaidDays(from, endDate);
    if (days > 0) parts.push(part(false, from, endDate, days));
  }
  return parts.some((p) => !p.paid) ? parts : null;
}
