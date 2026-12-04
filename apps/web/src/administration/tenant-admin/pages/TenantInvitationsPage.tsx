import { useCallback, useEffect, useState } from 'react';
import {
  Page,
  PageHeader,
  Section,
  Card,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  TableSkeleton,
  Badge,
  Stack,
  Inline,
  Button,
  IconButton,
  Modal,
  EmptyState,
  Alert,
} from '../../../design-system/components';
import { BezentIcon } from '../../../design-system/icons';
import { useToast } from '../../../platform/toast';
import { tenantAdminApi, TenantAdminApiError } from '../api/tenantAdminApi';
import type { TenantInvitationSummary } from '../types/tenantAdmin.types';

type StatusVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const STATUS_BADGE: Record<
  TenantInvitationSummary['status'],
  { label: string; variant: StatusVariant }
> = {
  pending: { label: 'Pending', variant: 'warning' },
  accepted: { label: 'Accepted', variant: 'success' },
  expired: { label: 'Expired', variant: 'neutral' },
  cancelled: { label: 'Cancelled', variant: 'danger' },
};

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function TenantInvitationsPage() {
  const toast = useToast();
  const [invitations, setInvitations] = useState<TenantInvitationSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<TenantInvitationSummary | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await tenantAdminApi.listTenantInvitations();
      setInvitations(data);
    } catch (err) {
      setError(err instanceof TenantAdminApiError ? err.message : 'Could not load invitations');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleResend = async (invitation: TenantInvitationSummary) => {
    setResendingId(invitation.id);
    try {
      await tenantAdminApi.resendCompanyInvitation(invitation.companyId, invitation.id);
      toast.success(`Invitation re-sent to ${invitation.email}`);
      await loadData();
    } catch (err) {
      toast.danger(
        err instanceof TenantAdminApiError ? err.message : 'Could not resend invitation',
      );
    } finally {
      setResendingId(null);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setIsCancelling(true);
    try {
      await tenantAdminApi.cancelCompanyInvitation(cancelTarget.companyId, cancelTarget.id);
      toast.success(`Invitation for ${cancelTarget.email} cancelled`);
      setCancelTarget(null);
      await loadData();
    } catch (err) {
      toast.danger(
        err instanceof TenantAdminApiError ? err.message : 'Could not cancel invitation',
      );
    } finally {
      setIsCancelling(false);
    }
  };

  const pendingCount = invitations.filter((inv) => inv.status === 'pending').length;

  return (
    <Page>
      <PageHeader
        title="Invitations"
        subtitle="Manage pending email invitations and onboarding registrations across the tenant."
      />

      <Stack gap="lg">
        <Section title={`Invitations (${invitations.length} · ${pendingCount} pending)`}>
          {loading ? (
            <Card padding="none">
              <Table compact hoverable>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Email</TableHeaderCell>
                    <TableHeaderCell>Company</TableHeaderCell>
                    <TableHeaderCell>Role</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell>Invited</TableHeaderCell>
                    <TableHeaderCell>Expires</TableHeaderCell>
                    <TableHeaderCell className="bezent-table-col--actions">Actions</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableSkeleton
                  rows={6}
                  columns={7}
                  hasAvatarFirstCol={false}
                  label="Loading invitations…"
                />
              </Table>
            </Card>
          ) : error ? (
            <Alert variant="danger" title="Could not load invitations">
              <span>{error}</span>
              <Inline gap="xs">
                <Button variant="secondary" size="sm" onClick={loadData}>
                  Retry
                </Button>
              </Inline>
            </Alert>
          ) : invitations.length === 0 ? (
            <EmptyState
              title="No Pending Invitations"
              description="There are currently no active or pending member invitations in this tenant."
            />
          ) : (
            <Card padding="none">
              <Table compact hoverable>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Email</TableHeaderCell>
                    <TableHeaderCell>Company</TableHeaderCell>
                    <TableHeaderCell>Role</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell>Invited</TableHeaderCell>
                    <TableHeaderCell>Expires</TableHeaderCell>
                    <TableHeaderCell className="bezent-table-col--actions">Actions</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {invitations.map((invitation) => {
                    const statusBadge = STATUS_BADGE[invitation.status];
                    const isPending = invitation.status === 'pending';
                    return (
                      <TableRow key={invitation.id}>
                        <TableCell>
                          <strong>{invitation.email}</strong>
                        </TableCell>
                        <TableCell>{invitation.companyName}</TableCell>
                        <TableCell>{invitation.roleLabel}</TableCell>
                        <TableCell>
                          <Badge variant={statusBadge.variant} size="sm">
                            {statusBadge.label.toUpperCase()}
                          </Badge>
                        </TableCell>
                        <TableCell>{formatDate(invitation.invitedAt)}</TableCell>
                        <TableCell>{formatDate(invitation.expiresAt)}</TableCell>
                        <TableCell className="bezent-table-col--actions">
                          {isPending ? (
                            <Inline gap="xs">
                              <IconButton
                                label={`Resend invitation to ${invitation.email}`}
                                variant="ghost"
                                onClick={() => handleResend(invitation)}
                                disabled={resendingId === invitation.id}
                              >
                                <BezentIcon name="sync" size={16} />
                              </IconButton>
                              <IconButton
                                label={`Cancel invitation to ${invitation.email}`}
                                variant="ghost"
                                onClick={() => setCancelTarget(invitation)}
                              >
                                <BezentIcon name="close" size={16} />
                              </IconButton>
                            </Inline>
                          ) : (
                            <span className="bezent-card__desc">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          )}
        </Section>
      </Stack>

      <Modal
        isOpen={!!cancelTarget}
        onClose={() => setCancelTarget(null)}
        title="Cancel this invitation?"
        size="sm"
      >
        <Stack gap="md">
          <span className="bezent-card__desc">
            {cancelTarget
              ? `The invitation to ${cancelTarget.email} for ${cancelTarget.companyName} will be cancelled and can no longer be accepted.`
              : ''}
          </span>
          <Inline justify="end" gap="sm">
            <Button variant="outline" onClick={() => setCancelTarget(null)}>
              Keep Invitation
            </Button>
            <Button variant="danger" onClick={handleConfirmCancel} disabled={isCancelling}>
              {isCancelling ? 'Cancelling...' : 'Cancel Invitation'}
            </Button>
          </Inline>
        </Stack>
      </Modal>
    </Page>
  );
}
