import { useState } from 'react';
import { Button, Input, Modal } from '../../../../../design-system/components';
import { appConfig } from '../../../../../app/config/env';
import { useToast } from '../../../../../platform/toast';
import { essLeaveApi } from '../../api/essLeaveApi';

const PASTE_HINT = 'In Google Calendar or Outlook, add a calendar "from URL" and paste it.';

/** Copies a private link to subscribe to leave and holidays from Google Calendar or Outlook. */
export function CalendarSyncButton() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  // Set when the browser will not copy for us, so the person can copy it themselves.
  const [manualLink, setManualLink] = useState<string | null>(null);

  const copy = async () => {
    setBusy(true);
    try {
      const { path } = await essLeaveApi.getCalendarSubscription();
      const url = new URL(`${appConfig.apiBaseUrl}${path}`, window.location.origin).href;
      try {
        await navigator.clipboard.writeText(url);
        toast.success(`Link copied. ${PASTE_HINT}`);
      } catch {
        setManualLink(url);
      }
    } catch {
      toast.error('Could not get the calendar link.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="secondary" disabled={busy} onClick={() => void copy()}>
        Sync calendar
      </Button>
      <Modal
        isOpen={manualLink !== null}
        onClose={() => setManualLink(null)}
        title="Your calendar link"
        description={`Copy this private link. ${PASTE_HINT}`}
      >
        <Input
          label="Calendar link"
          value={manualLink ?? ''}
          readOnly
          onFocus={(e) => e.currentTarget.select()}
        />
      </Modal>
    </>
  );
}
