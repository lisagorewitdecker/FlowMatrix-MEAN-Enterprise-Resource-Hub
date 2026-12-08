import { sendPasswordResetEmail as sendResetLinkEmail } from './email.service';

// Compatibility wrapper: builds the reset link from a raw token and delegates delivery to email.service
export async function sendPasswordResetEmail(toEmail: string, rawToken: string): Promise<void> {
  const origin = (process.env.FRONTEND_ORIGIN || '').split(',')[0].trim() || 'http://localhost:4200';
  const resetUrl = `${origin.replace(/\/+$/, '')}/reset-password?token=${encodeURIComponent(rawToken)}`;
  await sendResetLinkEmail(toEmail, resetUrl);
}
