import { describe, it, expect, vi } from 'vitest';
import { LeaveEmailService, type PendingMail } from '../service/leaveEmail.service.js';

const row = (patch: Partial<PendingMail>): PendingMail => ({
  id: 'n1',
  type: 'action_required',
  title: 'Leave request',
  message: 'Asha applied for leave.',
  to: 'boss@example.com',
  ...patch,
});

const make = (rows: PendingMail[], send = vi.fn().mockResolvedValue(undefined)) => ({
  send,
  service: new LeaveEmailService({ findCommitted: async () => rows }, { send }),
});

describe('leave email', () => {
  it('emails committed action, success and warning notices', async () => {
    const { service, send } = make([
      row({}),
      row({ id: 'n2', type: 'success' }),
      row({ id: 'n3', type: 'warning' }),
    ]);
    expect(await service.deliver(['n1', 'n2', 'n3'])).toBe(3);
    expect(send).toHaveBeenCalledWith({
      to: 'boss@example.com',
      subject: 'Leave request',
      text: 'Asha applied for leave.',
    });
  });

  it('keeps info notices and recipients without an address in-app only', async () => {
    const { service, send } = make([row({ type: 'info' }), row({ id: 'n2', to: ' ' })]);
    expect(await service.deliver(['n1', 'n2'])).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it('mails nothing for rows that were never committed', async () => {
    const { service, send } = make([]);
    expect(await service.deliver(['rolled-back'])).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it('survives a failing send and keeps going', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('smtp down')).mockResolvedValue(undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { service } = make([row({}), row({ id: 'n2' })], send);
    expect(await service.deliver(['n1', 'n2'])).toBe(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('delivery failed'));
    warn.mockRestore();
  });
});
