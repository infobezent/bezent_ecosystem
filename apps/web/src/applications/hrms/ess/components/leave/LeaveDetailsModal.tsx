import {
  Alert,
  Badge,
  Button,
  Divider,
  Grid,
  Modal,
  Stack,
} from '../../../../../design-system/components';
import type { EssLeaveRequest } from '../../api/essLeaveApi';
import {
  capitalise,
  formatDaysLabel,
  formatShortDate,
  statusBadgeVariant,
  toneOf,
} from './leaveUtils';

export interface LeaveDetailsModalProps {
  request: EssLeaveRequest | null;
  onClose: () => void;
}

/**
 * Reusable modal showing full details of a leave request.
 */
export function LeaveDetailsModal({ request, onClose }: LeaveDetailsModalProps) {
  if (!request) return null;

  return (
    <Modal
      isOpen={true}
      title="Leave Request Details"
      onClose={onClose}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <Stack gap="md">
        <Grid columns={2} gap="md">
          <Stack gap="xs">
            <span>Leave Type</span>
            <Badge variant={toneOf(request.colorToken)}>{request.leaveTypeName}</Badge>
          </Stack>
          <Stack gap="xs">
            <span>Status</span>
            <Badge variant={statusBadgeVariant(request.status)}>{capitalise(request.status)}</Badge>
          </Stack>
          <Stack gap="xs">
            <span>From Date</span>
            <strong>{formatShortDate(request.startDate)}</strong>
          </Stack>
          <Stack gap="xs">
            <span>To Date</span>
            <strong>{formatShortDate(request.endDate)}</strong>
          </Stack>
          <Stack gap="xs">
            <span>Duration</span>
            <strong>{formatDaysLabel(request.totalDays, request.session)}</strong>
          </Stack>
          <Stack gap="xs">
            <span>Applied On</span>
            <span>{formatShortDate(request.createdAt.slice(0, 10))}</span>
          </Stack>
        </Grid>

        <Divider />

        <Stack gap="xs">
          <span>Reason</span>
          <p>{request.reason}</p>
        </Stack>

        {request.attachmentUrl && (
          <Stack gap="xs">
            <span>Attachment</span>
            <a
              href={request.attachmentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ess-leave-attachment-link"
            >
              {request.attachmentName || 'View supporting document'}
            </a>
          </Stack>
        )}

        {request.status === 'pending' && (
          <Alert variant="info" title="Under Review">
            Your application is currently pending review by your reporting manager or HR.
          </Alert>
        )}
        {request.status === 'cancellation_pending' && (
          <Alert variant="info" title="Cancellation requested">
            This leave stays booked until the cancellation is approved.
          </Alert>
        )}
        {request.status === 'rejected' && request.rejectionReason && (
          <Stack gap="xs">
            <span>Rejection reason</span>
            <p>{request.rejectionReason}</p>
          </Stack>
        )}
        {request.status === 'approved' && (
          <Alert variant="success" title="Approved">
            This leave has been approved and booked against your leave balance.
          </Alert>
        )}
        {request.status === 'rejected' && (
          <Alert variant="error" title="Not Approved">
            This leave application was rejected. Please contact your manager for details.
          </Alert>
        )}
        {request.status === 'cancelled' && (
          <Alert variant="info" title="Cancelled">
            This leave request was cancelled. Any reserved balance was returned to your quota.
          </Alert>
        )}
      </Stack>
    </Modal>
  );
}
