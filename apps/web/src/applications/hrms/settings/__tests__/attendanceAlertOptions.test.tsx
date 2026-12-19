// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { GeneralTab } from '../attendance/tabs/GeneralTab';

/**
 * Audit ATT-15: the alert options offered email, digests, escalation, HR and
 * device-admin recipients and three events that nothing sends. Only what the
 * alert service delivers is offered.
 */
beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

function openAlertOptions(): string {
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() =>
    root!.render(
      <GeneralTab
        initialSettings={{
          timezone: 'UTC',
          alertSettings: {
            events: {},
            timing: { digestFrequency: 'daily' },
            escalation: { enabled: false },
          },
        }}
      />,
    ),
  );
  const configure = [...host.querySelectorAll('button')].find(
    (b) => b.textContent === 'Configure Options',
  );
  expect(configure).toBeDefined();
  act(() => configure!.click());
  return host.textContent ?? '';
}

describe('Attendance alert options (ATT-15)', () => {
  it('offers only the events, recipients and channel the alert service delivers', () => {
    const text = openAlertOptions();

    for (const label of [
      'Missing Punch',
      'Late Arrival',
      'Early Exit',
      'Regularization Pending',
      'Reporting Manager',
      'Assigned Approver',
      'In-App Notification Drawer',
    ]) {
      expect(text).toContain(label);
    }
    for (const label of [
      'Attendance Exceptions',
      'On-Duty Pending',
      'Device Sync Failure',
      'Device Admin',
      'Email Digest',
      'Digest Frequency',
      'Approval Escalation',
      'Missing Punch Delay',
    ]) {
      expect(text).not.toContain(label);
    }
  });

  it('says that email, digests and escalation are not available yet', () => {
    const text = openAlertOptions();

    expect(text).toContain('Email, digests, escalation, and alerts to HR or device admins');
  });
});
