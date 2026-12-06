import nodemailer from 'nodemailer';

interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  requireTLS?: boolean;
  auth?: { user: string; pass: string };
  from?: string;
}

let cachedConfig: string | undefined;
let cachedTransporter: ReturnType<typeof nodemailer.createTransport> | undefined;

export const isEmailConfigured = (): boolean => Boolean(process.env.SMTP_HOST?.trim());

const getSmtpConfig = (): SmtpConfig | undefined => {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) return undefined;

  const portValue = process.env.SMTP_PORT?.trim();
  const port = portValue ? Number(portValue) : 587;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be a valid port number.');
  }

  const secureValue = process.env.SMTP_SECURE?.trim().toLowerCase();
  let secure = port === 465;
  if (secureValue) {
    if (secureValue !== 'true' && secureValue !== 'false') {
      throw new Error('SMTP_SECURE must be either true or false.');
    }
    secure = secureValue === 'true';
  }

  const requireTLSValue = process.env.SMTP_REQUIRE_TLS?.trim().toLowerCase();
  if (requireTLSValue && requireTLSValue !== 'true' && requireTLSValue !== 'false') {
    throw new Error('SMTP_REQUIRE_TLS must be either true or false.');
  }

  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (Boolean(user) !== Boolean(pass)) {
    throw new Error('SMTP_USER and SMTP_PASS must both be provided when SMTP authentication is used.');
  }

  return {
    host,
    port,
    secure,
    ...(requireTLSValue ? { requireTLS: requireTLSValue === 'true' } : {}),
    ...(user && pass ? { auth: { user, pass } } : {}),
    from: process.env.MAIL_FROM?.trim() || user
  };
};

const getTransporter = (config: SmtpConfig): ReturnType<typeof nodemailer.createTransport> => {
  const configKey = JSON.stringify(config);
  if (!cachedTransporter || cachedConfig !== configKey) {
    const { from: _from, ...transportOptions } = config;
    cachedTransporter = nodemailer.createTransport(transportOptions);
    cachedConfig = configKey;
  }
  return cachedTransporter;
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    return entities[character];
  });

export const sendPasswordResetEmail = async (to: string, link: string): Promise<{ sent: boolean }> => {
  const config = getSmtpConfig();
  if (!config) return { sent: false };

  await getTransporter(config).sendMail({
    from: config.from,
    to,
    subject: 'Reset your TaktGrid password',
    text: `We received a request to reset your TaktGrid password. Use this link to choose a new password: ${link}\n\nIf you did not request a password reset, you can ignore this email.`,
    html: `<p>We received a request to reset your TaktGrid password.</p><p><a href="${escapeHtml(link)}">Reset your password</a></p><p>If you did not request a password reset, you can ignore this email.</p>`
  });

  return { sent: true };
};