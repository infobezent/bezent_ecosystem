export interface ForecastInput {
  leaveTypeId: string;
  leaveTypeName: string;
  leaveTypeCode: string;
  /** Null when the type is not tracked. */
  availableDays: number | null;
}

export interface ForecastLine {
  leaveTypeId: string;
  leaveTypeName: string;
  leaveTypeCode: string;
  availableToday: number;
  /** Days that accrue between today and the chosen date. */
  accruing: number;
  projected: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Today's balance plus what accrues by the chosen date; approved leave is already deducted. */
export function buildForecast(
  balances: ForecastInput[],
  accruedToday: Map<string, number>,
  accruedThen: Map<string, number>,
): ForecastLine[] {
  return balances
    .filter((b): b is ForecastInput & { availableDays: number } => b.availableDays !== null)
    .map((b) => {
      const gain = (accruedThen.get(b.leaveTypeId) ?? 0) - (accruedToday.get(b.leaveTypeId) ?? 0);
      const accruing = round(Math.max(0, gain));
      return {
        leaveTypeId: b.leaveTypeId,
        leaveTypeName: b.leaveTypeName,
        leaveTypeCode: b.leaveTypeCode,
        availableToday: b.availableDays,
        accruing,
        projected: round(b.availableDays + accruing),
      };
    });
}
