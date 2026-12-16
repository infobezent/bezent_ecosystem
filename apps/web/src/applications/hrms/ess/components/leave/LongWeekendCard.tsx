import { Badge, Card, Stack, Inline } from '../../../../../design-system/components';
import { findLongWeekends, type LongWeekendHoliday } from './longWeekends';

const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

export function LongWeekendCard({
  holidays,
  workingDays,
  cycleEnd,
}: {
  holidays: LongWeekendHoliday[];
  workingDays?: string[];
  cycleEnd?: string;
}) {
  if (!cycleEnd) return null;
  const today = new Date().toISOString().slice(0, 10);
  const options = findLongWeekends(holidays, workingDays ?? [], today, cycleEnd);
  if (options.length === 0) return null;

  return (
    <Card padding="lg" className="ess-leave-section-card">
      <div className="ess-leave-section-head">
        <h2 className="ess-leave-section-title">Long Weekends</h2>
      </div>
      <Stack gap="sm">
        {options.map((o) => (
          <Inline key={`${o.start}|${o.end}`} gap="sm" align="center" wrap>
            <strong>
              {day(o.start)} – {day(o.end)}
            </strong>
            <Badge variant="info">{o.totalDays} days</Badge>
            {o.leaveDate ? (
              <Badge variant="warning">Take {day(o.leaveDate)} off</Badge>
            ) : (
              <Badge variant="success">No leave needed</Badge>
            )}
            <span>{o.holidayNames.join(', ')}</span>
          </Inline>
        ))}
      </Stack>
    </Card>
  );
}
