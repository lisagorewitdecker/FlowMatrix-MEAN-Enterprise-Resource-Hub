import { afterAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import nodemailer from 'nodemailer';
import { isEmailConfigured, sendPasswordResetEmail } from '../services/email.service';

type AnyMock = jest.Mock<(...args: any[]) => any>;

jest.mock('nodemailer', () => ({
  __esModule: true,
  default: { createTransport: jest.fn() }
}));

const MockedNodemailer = nodemailer as unknown as { createTransport: AnyMock };
const originalEnv = process.env;
const sendMail = jest.fn<(...args: any[]) => Promise<unknown>>();

describe('Email Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PORT;
    delete process.env.SMTP_SECURE;
    delete process.env.SMTP_REQUIRE_TLS;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.MAIL_FROM;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('reports SMTP as unconfigured and does not create a transport', async () => {
    expect(isEmailConfigured()).toBe(false);

    await expect(sendPasswordResetEmail('user@example.com', 'http://localhost/reset?token=abc')).resolves.toEqual({
      sent: false
    });
    expect(MockedNodemailer.createTransport).not.toHaveBeenCalled();
  });

  it('creates an SMTP transport lazily and sends a text and HTML reset email', async () => {
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.SMTP_PORT = '465';
    process.env.SMTP_USER = 'mailer@example.com';
    process.env.SMTP_PASS = 'smtp-password';
    const link = 'https://app.example.com/reset-password?token=abc123';
    sendMail.mockResolvedValue({ messageId: 'message-123' });
    MockedNodemailer.createTransport.mockReturnValue({ sendMail });

    expect(isEmailConfigured()).toBe(true);
    await expect(sendPasswordResetEmail('user@example.com', link)).resolves.toEqual({ sent: true });

    expect(MockedNodemailer.createTransport).toHaveBeenCalledWith({
      host: 'smtp.example.com',
      port: 465,
      secure: true,
      auth: { user: 'mailer@example.com', pass: 'smtp-password' }
    });
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'mailer@example.com',
        to: 'user@example.com',
        subject: 'Reset your TaktGrid password',
        text: expect.stringContaining(link),
        html: expect.stringContaining(link)
      })
    );
  });

  it('requires STARTTLS and authenticates with the configured GoDaddy mailbox', async () => {
    process.env.SMTP_HOST = 'smtpout.secureserver.net';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_SECURE = 'false';
    process.env.SMTP_REQUIRE_TLS = 'true';
    process.env.SMTP_USER = 'prod@taktgrid.net';
    process.env.SMTP_PASS = 'test-secret';
    sendMail.mockResolvedValue({ messageId: 'message-123' });
    MockedNodemailer.createTransport.mockReturnValue({ sendMail });

    await expect(sendPasswordResetEmail('user@example.com', 'https://app.example.com/reset')).resolves.toEqual({
      sent: true
    });
    expect(MockedNodemailer.createTransport).toHaveBeenCalledWith({
      host: 'smtpout.secureserver.net',
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: 'prod@taktgrid.net', pass: 'test-secret' }
    });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ from: 'prod@taktgrid.net' }));
  });

  it('rejects invalid STARTTLS settings and incomplete authentication', async () => {
    process.env.SMTP_HOST = 'smtpout.secureserver.net';
    process.env.SMTP_REQUIRE_TLS = 'invalid';
    await expect(sendPasswordResetEmail('user@example.com', 'https://app.example.com/reset')).rejects.toThrow(
      'SMTP_REQUIRE_TLS must be either true or false.'
    );

    process.env.SMTP_REQUIRE_TLS = 'true';
    process.env.SMTP_USER = 'prod@taktgrid.net';
    await expect(sendPasswordResetEmail('user@example.com', 'https://app.example.com/reset')).rejects.toThrow(
      'SMTP_USER and SMTP_PASS must both be provided'
    );
    expect(MockedNodemailer.createTransport).not.toHaveBeenCalled();
  });
});