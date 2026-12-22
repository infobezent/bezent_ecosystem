import { useState } from 'react';
import { Button } from '../../../../../design-system/components';
import { appConfig } from '../../../../../app/config/env';
import { useToast } from '../../../../../platform/toast';
import { essLeaveApi } from '../../api/essLeaveApi';

/** Copies a private link to subscribe to leave and holidays from Google Calendar or Outlook. */
export function CalendarSyncButton() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const copy = async () => {
    setBusy(true);
    try {
      const { path } = await essLeaveApi.getCalendarSubscription();
      const url = new URL(`${appConfig.apiBaseUrl}${path}`, window.location.origin).href;
      await navigator.clipboard.writeText(url);
      toast.success(
        'Link copied. In Google Calendar or Outlook, add a calendar "from URL" and paste it.',
      );
    } catch {
      toast.error('Could not copy the calendar link.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button variant="secondary" disabled={busy} onClick={() => void copy()}>
      Sync calendar
    </Button>
  );
}
