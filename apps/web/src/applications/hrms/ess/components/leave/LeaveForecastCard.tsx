import { useState } from 'react';
import {
  Alert,
  Card,
  LocaleDatePicker,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../../../../design-system/components';
import { essLeaveApi, type EssLeaveForecast } from '../../api/essLeaveApi';

/** Lets an employee see what their balance will be on a later date this leave year. */
export function LeaveForecastCard({ cycleEnd }: { cycleEnd?: string }) {
  const [date, setDate] = useState('');
  const [forecast, setForecast] = useState<EssLeaveForecast | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = async (next: string) => {
    setDate(next);
    setForecast(null);
    setError(null);
    if (!next) return;
    try {
      setForecast(await essLeaveApi.getForecast(next));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not work out the forecast');
    }
  };

  return (
    <Card padding="lg" className="ess-leave-section-card">
      <div className="ess-leave-section-head">
        <h2 className="ess-leave-section-title">Balance Forecast</h2>
      </div>
      <LocaleDatePicker
        label="Balance on"
        value={date}
        minDate={new Date().toISOString().slice(0, 10)}
        maxDate={cycleEnd}
        onChange={(next) => void choose(next)}
      />
      {error && <Alert variant="error">{error}</Alert>}
      {forecast && (
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Leave Type</TableHeaderCell>
              <TableHeaderCell>Today</TableHeaderCell>
              <TableHeaderCell>Accruing</TableHeaderCell>
              <TableHeaderCell>On that date</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {forecast.lines.map((line) => (
              <TableRow key={line.leaveTypeId}>
                <TableCell>{line.leaveTypeName}</TableCell>
                <TableCell>{line.availableToday}</TableCell>
                <TableCell>+{line.accruing}</TableCell>
                <TableCell>
                  <strong>{line.projected}</strong>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
