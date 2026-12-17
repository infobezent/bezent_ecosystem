import { useCallback, useEffect, useState } from 'react';
import {
  Actions,
  Alert,
  Badge,
  Button,
  FormField,
  IconButton,
  LoadingState,
  Modal,
  Spinner,
  Stack,
  Textarea,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import {
  applyEmployeeAction,
  cancelEmployeeAction,
  fetchEmployeeAction,
  type EmployeeActionDetail as EmployeeActionDetailData,
} from '../api/employeeAdministrationApi';
import { ACTION_STATUS_LABELS, actionStatusVariant, actionTypeLabel } from '../model/actionCatalog';
import { EmployeeActionDetail } from './EmployeeActionDetail';
import { ClearanceChecklist } from './ClearanceChecklist';

export interface EmployeeActionDetailModalProps {
  actionId: string | null;
  today: string;
  onClose: () => void;
  /** Called after the action was applied or cancelled on the server. */
  onChanged: (action: EmployeeActionDetailData, message: string) => void;
  /** Navigates to the canonical Employee Profile. */
  onOpenEmployee: (employeeId: string) => void;
}

export function EmployeeActionDetailModal({
  actionId,
  today,
  onClose,
  onChanged,
  onOpenEmployee,
}: EmployeeActionDetailModalProps) {
  const [action, setAction] = useState<EmployeeActionDetailData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'apply' | 'cancel' | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!actionId) return;
    let active = true;
    setAction(null);
    setLoadError(null);
    setCommandError(null);
    setConfirmingCancel(false);
    setCancelReason('');

    fetchEmployeeAction(actionId)
      .then((data) => active && setAction(data))
      .catch((err: unknown) => {
        if (active) setLoadError(err instanceof Error ? err.message : 'Failed to load action');
      });

    return () => {
      active = false;
    };
  }, [actionId, reloadKey]);

  const retry = useCallback(() => setReloadKey((key) => key + 1), []);

  const handleApply = async () => {
    if (!action) return;
    setBusy('apply');
    setCommandError(null);
    try {
      const applied = await applyEmployeeAction(action.id, action.version);
      setAction(applied);
      onChanged(
        applied,
        `${actionTypeLabel(applied.actionType)} applied to ${applied.employeeName}.`,
      );
    } catch (err) {
      setCommandError(err instanceof Error ? err.message : 'Failed to apply action');
    } finally {
      setBusy(null);
    }
  };

  const handleCancel = async () => {
    if (!action) return;
    setBusy('cancel');
    setCommandError(null);
    try {
      const cancelled = await cancelEmployeeAction(action.id, action.version, cancelReason.trim());
      setAction(cancelled);
      setConfirmingCancel(false);
      onChanged(
        cancelled,
        `${actionTypeLabel(cancelled.actionType)} for ${cancelled.employeeName} was cancelled.`,
      );
    } catch (err) {
      setCommandError(err instanceof Error ? err.message : 'Failed to cancel action');
    } finally {
      setBusy(null);
    }
  };

  const isPending = action?.status === 'pending';
  const notYetEffective = Boolean(action && action.effectiveDate > today);

  const footer = isPending ? (
    confirmingCancel ? (
      <Actions align="end" gap="sm">
        <IconButton
          variant="ghost"
          tooltipDirection="up"
          label="Keep Action"
          onClick={() => setConfirmingCancel(false)}
          disabled={busy !== null}
        >
          <BezentIcon name="undo" size={18} />
        </IconButton>
        <IconButton
          variant="solid"
          tooltipDirection="up"
          label={busy === 'cancel' ? 'Cancelling...' : 'Confirm Cancellation'}
          onClick={handleCancel}
          disabled={busy !== null}
        >
          {busy === 'cancel' ? <Spinner size="sm" /> : <BezentIcon name="delete" size={18} />}
        </IconButton>
      </Actions>
    ) : (
      <Actions align="end" gap="sm">
        <IconButton
          variant="ghost"
          tooltipDirection="up"
          label="Cancel Action"
          onClick={() => setConfirmingCancel(true)}
          disabled={busy !== null}
        >
          <BezentIcon name="block" size={18} />
        </IconButton>
        <IconButton
          variant="solid"
          tooltipDirection="up"
          label={busy === 'apply' ? 'Applying...' : 'Apply Action'}
          onClick={handleApply}
          disabled={notYetEffective || busy !== null}
        >
          {busy === 'apply' ? <Spinner size="sm" /> : <BezentIcon name="check" size={18} />}
        </IconButton>
      </Actions>
    )
  ) : (
    <Actions align="end">
      <IconButton variant="ghost" tooltipDirection="up" label="Close" onClick={onClose}>
        <BezentIcon name="close" size={18} />
      </IconButton>
    </Actions>
  );

  return (
    <Modal
      isOpen={actionId !== null}
      onClose={onClose}
      variant="drawer"
      size="drawer"
      className="bezent-wf-action-drawer"
      title={action ? actionTypeLabel(action.actionType) : 'Employee Action'}
      headerActions={
        action ? (
          <Badge variant={actionStatusVariant(action.status)} size="sm">
            {ACTION_STATUS_LABELS[action.status]}
          </Badge>
        ) : undefined
      }
      footer={action ? footer : undefined}
    >
      {loadError ? (
        <Stack gap="sm" align="start">
          <Alert variant="error" title="The action could not be loaded">
            {loadError}
          </Alert>
          <Button variant="outline" size="sm" onClick={retry}>
            Retry
          </Button>
        </Stack>
      ) : !action ? (
        <LoadingState label="Loading action…" minHeight="sm" />
      ) : (
        <Stack gap="md">
          {commandError && (
            <Alert variant="error" title="The request was not completed">
              {commandError}
            </Alert>
          )}
          {confirmingCancel && (
            <FormField label="Cancellation Reason" htmlFor="employee-action-cancel-reason">
              <Textarea
                id="employee-action-cancel-reason"
                rows={2}
                maxLength={1000}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </FormField>
          )}
          <EmployeeActionDetail action={action} today={today} onOpenEmployee={onOpenEmployee} />
          {(action.actionType === 'resignation' || action.actionType === 'termination') && (
            <ClearanceChecklist actionId={action.id} />
          )}
        </Stack>
      )}
    </Modal>
  );
}
