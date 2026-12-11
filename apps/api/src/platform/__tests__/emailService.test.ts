import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assertProductionAuthConfig, env } from '../../app/config/env.js';
import { EmailService } from '../email/service/email.service.js';
import type { EmailOutboxRepository } from '../email/repository/emailOutbox.repository.js';

describe('EmailService — Resend HTTPS transport', () => {
  const origTransport = env.email.transport;
  const origFrom = env.email.from;
  const origApiKey = env.email.resend.apiKey;
  const origApiUrl = env.email.resend.apiUrl;
  const origOtpSecret = env.otpSecret;
  const origNodeEnv = env.nodeEnv;

  const mockOutbox = {
    record: vi.fn(),
  } as unknown as EmailOutboxRepository;

  beforeEach(() => {
    env.email.transport = 'resend';
    env.email.from = 'BEZENT <no-reply@example.com>';
    env.email.resend.apiKey = 're_test_123456';
    env.email.resend.apiUrl = 'https://api.resend.com/emails';
  });

  afterEach(() => {
    env.email.transport = origTransport;
    env.email.from = origFrom;
    env.email.resend.apiKey = origApiKey;
    env.email.resend.apiUrl = origApiUrl;
    env.otpSecret = origOtpSecret;
    env.nodeEnv = origNodeEnv;
    vi.restoreAllMocks();
  });

  it('sends email via Resend HTTPS API with expected payload and bearer header', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => '{"id":"msg_123"}',
    });
    vi.stubGlobal('fetch', fetchMock);

    const svc = new EmailService(mockOutbox);
    await svc.send({
      to: 'user@company.com',
      subject: 'Your BEZENT sign-in code',
      text: 'Your code is 123456',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer re_test_123456',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'BEZENT <no-reply@example.com>',
        to: ['user@company.com'],
        subject: 'Your BEZENT sign-in code',
        text: 'Your code is 123456',
      }),
    });
  });

  it('throws when Resend API returns a non-2xx response', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      text: async () => 'Invalid API key',
    });
    vi.stubGlobal('fetch', fetchMock);

    const svc = new EmailService(mockOutbox);
    await expect(
      svc.send({
        to: 'user@company.com',
        subject: 'Test',
        text: 'Hello',
      }),
    ).rejects.toThrow('Resend email delivery failed (403): Invalid API key');
  });

  it('throws when RESEND_API_KEY is missing', async () => {
    env.email.resend.apiKey = undefined;
    const svc = new EmailService(mockOutbox);

    await expect(
      svc.send({
        to: 'user@company.com',
        subject: 'Test',
        text: 'Hello',
      }),
    ).rejects.toThrow('RESEND_API_KEY is required when EMAIL_TRANSPORT=resend');
  });

  it('assertProductionAuthConfig accepts resend when RESEND_API_KEY, MAIL_FROM, and OTP_SECRET are set', () => {
    const origDepEnv = process.env.BEZENT_DEPLOYMENT_ENV;
    const origProcNodeEnv = process.env.NODE_ENV;
    const origReviewAuth = process.env.ENABLE_REVIEW_PASSWORD_AUTH;
    const origUatEnabled = process.env.ENABLE_UAT_FIXED_OTP;
    const origUatOtp = process.env.UAT_FIXED_OTP;

    delete process.env.BEZENT_DEPLOYMENT_ENV;
    delete process.env.ENABLE_REVIEW_PASSWORD_AUTH;
    delete process.env.ENABLE_UAT_FIXED_OTP;
    delete process.env.UAT_FIXED_OTP;
    process.env.NODE_ENV = 'production';
    env.nodeEnv = 'production';
    env.otpSecret = 'a'.repeat(32);

    try {
      expect(() => assertProductionAuthConfig()).not.toThrow();

      env.email.resend.apiKey = undefined;
      expect(() => assertProductionAuthConfig()).toThrow('RESEND_API_KEY');
    } finally {
      if (origDepEnv !== undefined) process.env.BEZENT_DEPLOYMENT_ENV = origDepEnv;
      if (origProcNodeEnv !== undefined) process.env.NODE_ENV = origProcNodeEnv;
      else delete process.env.NODE_ENV;
      if (origReviewAuth !== undefined) process.env.ENABLE_REVIEW_PASSWORD_AUTH = origReviewAuth;
      if (origUatEnabled !== undefined) process.env.ENABLE_UAT_FIXED_OTP = origUatEnabled;
      if (origUatOtp !== undefined) process.env.UAT_FIXED_OTP = origUatOtp;
    }
  });
});
