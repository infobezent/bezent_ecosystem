import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Grid,
  Inline,
  LocaleDatePicker,
  Select,
  Stack,
} from '../../../../../design-system/components';
import { useToast } from '../../../../../platform/toast';
import { essLeaveApi, type EssLeaveDelegation } from '../../api/essLeaveApi';

/** Hand my leave approvals to a colleague while I'm away. */
export function LeaveDelegationCard() {
  const toast = useToast();
  const [items, setItems] = useState<EssLeaveDelegation[]>([]);
  const [people, setPeople] = useState<Array<{ id: string; name: string }>>([]);
  const [delegateId, setDelegateId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    essLeaveApi
      .listDelegations()
      .then(setItems)
      .catch(() => setItems([]));
  }, []);

  useEffect(() => {
    load();
    essLeaveApi
      .listDelegationColleagues()
      .then(setPeople)
      .catch(() => setPeople([]));
  }, [load]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await essLeaveApi.createDelegation({ delegateEmployeeId: delegateId, startDate, endDate });
      toast.success('Your approvals are delegated.');
      setDelegateId('');
      setStartDate('');
      setEndDate('');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the delegation');
    } finally {
      setSaving(false);
    }
  };

  const revoke = async (id: string) => {
    try {
      await essLeaveApi.revokeDelegation(id);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not end the delegation');
    }
  };

  return (
    <Card padding="lg" className="ess-leave-section-card">
      <div className="ess-leave-section-head">
        <h2 className="ess-leave-section-title">Delegate My Approvals</h2>
      </div>
      <Stack gap="md">
        {error && <Alert variant="error">{error}</Alert>}
        <Grid columns={3} gap="md">
          <Select
            label="Colleague"
            value={delegateId}
            onChange={(e) => setDelegateId(e.target.value)}
            options={[
              { value: '', label: 'Select a colleague' },
              ...people.map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
          <LocaleDatePicker label="From" value={startDate} onChange={setStartDate} />
          <LocaleDatePicker
            label="To"
            value={endDate}
            minDate={startDate || undefined}
            onChange={setEndDate}
          />
        </Grid>
        <Inline justify="end">
          <Button
            variant="primary"
            disabled={!delegateId || !startDate || !endDate || saving}
            onClick={() => void save()}
          >
            {saving ? 'Saving...' : 'Delegate'}
          </Button>
        </Inline>
        {items.map((d) => (
          <Inline key={d.id} gap="sm" align="center" wrap>
            <Badge variant={d.direction === 'given' ? 'info' : 'success'}>
              {d.direction === 'given' ? 'Delegated' : 'Covering'}
            </Badge>
            <span>
              {d.direction === 'given' ? `to ${d.delegateName}` : `for ${d.delegatorName}`},{' '}
              {d.startDate} – {d.endDate}
            </span>
            {d.direction === 'given' && (
              <Button variant="secondary" size="sm" onClick={() => void revoke(d.id)}>
                End
              </Button>
            )}
          </Inline>
        ))}
      </Stack>
    </Card>
  );
}
