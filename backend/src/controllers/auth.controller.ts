import crypto from 'crypto';
import { CookieOptions, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../models/User.model';
import { isEmailConfigured, sendPasswordResetEmail } from '../services/email.service';

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#^]).{8,}$/;
const PASSWORD_RULES_MESSAGE =
  'Password must be at least 8 characters long and include uppercase, lowercase, a number, and a special character (@$!%*?&#^).';
const FORGOT_PASSWORD_MESSAGE = 'If an account exists with this email, a password reset link has been generated.';
const REFRESH_COOKIE_NAME = 'refreshToken';
const BCRYPT_ROUNDS = 12;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type TokenUser = { _id: unknown; email: string; role: string };

const accessSecret = (): string => process.env.JWT_ACCESS_SECRET || 'access_secret';
const refreshSecret = (): string => process.env.JWT_REFRESH_SECRET || 'refresh_secret';
const hashRefreshToken = (token: string): string => crypto.createHash('sha256').update(token).digest('hex');

function refreshTokenMatches(token: string, storedHash: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(storedHash)) return false;
  return crypto.timingSafeEqual(Buffer.from(hashRefreshToken(token), 'hex'), Buffer.from(storedHash, 'hex'));
}

const refreshCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/'
});

function signAccessToken(user: TokenUser): string {
  return jwt.sign(
    { userId: String(user._id), email: user.email, role: user.role },
    accessSecret(),
    { expiresIn: '15m' }
  );
}

function signRefreshToken(user: TokenUser): string {
  return jwt.sign({ userId: String(user._id) }, refreshSecret(), { expiresIn: '7d' });
}

function frontendOrigin(): string {
  const configured = (process.env.FRONTEND_ORIGIN || '').split(',')[0].trim();
  return (configured || 'http://localhost:4200').replace(/\/+$/, '');
}

function toPublicUser(user: { _id: unknown; name?: string; email: string; role: string }) {
  return { id: user._id, name: user.name, email: user.email, role: user.role };
}

// POST /api/auth/signup and POST /api/auth/register
export async function signup(req: Request, res: Response) {
  const email = String(req.body?.email || '').toLowerCase().trim();
  const password = String(req.body?.password || '');

  if (!email || !password) {
    return res.status(400).json({ success: false, message: 'Email and password are required.' });
  }

  if (!PASSWORD_REGEX.test(password)) {
    return res.status(400).json({ success: false, message: PASSWORD_RULES_MESSAGE });
  }

  const existing = await User.findOne({ email });
  if (existing) {
    return res.status(400).json({ success: false, message: 'An account with this email already exists.' });
  }

  const name = String(req.body?.name || '').trim() || email.split('@')[0];
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = await User.create({ name, email, passwordHash, role: 'Contributor' });

  return res.status(201).json({
    success: true,
    message: 'Account created successfully.',
    userId: user._id,
    user: toPublicUser(user)
  });
}

export const register = signup;

// POST /api/auth/login
export async function login(req: Request, res: Response) {
  const email = String(req.body?.email || '').toLowerCase().trim();
  const password = String(req.body?.password || '');

  // Fail fast with 400 before touching the database
  if (!email || !password) {
    return res.status(400).json({ success: false, message: 'Email and password are required.' });
  }

  const user = await User.findOne({ email }).select('+refreshToken');
  if (!user || !(await user.comparePassword(password))) {
    return res.status(401).json({ success: false, message: 'Invalid email or password.' });
  }

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  user.refreshToken = hashRefreshToken(refreshToken);
  await user.save();

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, { ...refreshCookieOptions(), maxAge: REFRESH_TOKEN_TTL_MS });

  return res.status(200).json({ success: true, accessToken, user: toPublicUser(user) });
}

// POST /api/auth/refresh
export async function refresh(req: Request, res: Response) {
  const token = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;
  if (!token) {
    return res.status(401).json({ success: false, message: 'Refresh token not found.' });
  }

  try {
    const decoded = jwt.verify(String(token), refreshSecret()) as jwt.JwtPayload & { userId?: string; id?: string };
    const userId = decoded.userId ?? decoded.id ?? decoded.sub;
    const user = userId ? await User.findById(userId).select('+refreshToken') : null;

    if (!user || !user.refreshToken || !refreshTokenMatches(String(token), user.refreshToken)) {
      return res.status(401).json({ success: false, message: 'Invalid or expired refresh token.' });
    }

    return res.status(200).json({ success: true, accessToken: signAccessToken(user) });
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid or expired refresh token.' });
  }
}

// POST /api/auth/logout
export async function logout(req: Request, res: Response) {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  if (token) {
    try {
      const decoded = jwt.verify(String(token), refreshSecret()) as jwt.JwtPayload & { userId?: string; id?: string };
      const userId = decoded.userId ?? decoded.id ?? decoded.sub;
      if (userId) {
        await User.findByIdAndUpdate(userId, { $unset: { refreshToken: '' } });
      }
    } catch {
      // Ignore invalid or expired tokens during logout
    }
  }

  res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions());
  return res.status(200).json({ success: true, message: 'Logged out successfully.' });
}

// POST /api/auth/forgot-password
export async function forgotPassword(req: Request, res: Response) {
  const email = String(req.body?.email || '').toLowerCase().trim();
  if (!email) {
    return res.status(400).json({ success: false, message: 'Email address is required.' });
  }

  const user = await User.findOne({ email });
  // Always return the same response for unknown emails to prevent enumeration
  if (!user) {
    return res.status(200).json({ success: true, message: FORGOT_PASSWORD_MESSAGE });
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  user.resetPasswordToken = crypto.createHash('sha256').update(rawToken).digest('hex');
  user.resetPasswordExpires = new Date(Date.now() + RESET_TOKEN_TTL_MS);
  await user.save();

  const resetLink = `${frontendOrigin()}/reset-password?token=${rawToken}`;

  const clearResetToken = async (): Promise<void> => {
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();
  };

  const respondToEmailFailure = async (error: unknown): Promise<Response> => {
    console.error('Password reset email delivery failed:', error);
    try {
      await clearResetToken();
    } catch (error) {
      console.error('Failed to clear password reset token after email delivery failure:', error);
    }
    return res.status(200).json({ success: true, message: FORGOT_PASSWORD_MESSAGE });
  };

  if (!isEmailConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      return respondToEmailFailure(new Error('SMTP is not configured.'));
    }

    console.warn('SMTP is not configured; logging the password reset link for local development.');
    console.log(`[Password Reset Link]: ${resetLink}`);
    return res.status(200).json({ success: true, message: FORGOT_PASSWORD_MESSAGE });
  }

  try {
    await sendPasswordResetEmail(user.email, resetLink);
  } catch (error) {
    return respondToEmailFailure(error);
  }

  return res.status(200).json({ success: true, message: FORGOT_PASSWORD_MESSAGE });
}

// POST /api/auth/reset-password
export async function resetPassword(req: Request, res: Response) {
  const token = String(req.body?.token || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!token || !newPassword) {
    return res.status(400).json({ success: false, message: 'Token and new password are required.' });
  }

  if (!PASSWORD_REGEX.test(newPassword)) {
    return res.status(400).json({ success: false, message: PASSWORD_RULES_MESSAGE });
  }

  const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
  const user = await User.findOne({
    resetPasswordToken: hashedToken,
    resetPasswordExpires: { $gt: new Date() }
  });

  if (!user) {
    return res.status(400).json({ success: false, message: 'Token is invalid or has expired.' });
  }

  // Single-use: store the new hash and invalidate the reset token
  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  user.resetPasswordToken = undefined;
  user.resetPasswordExpires = undefined;
  await user.save();

  return res.status(200).json({ success: true, message: 'Password updated successfully. You can now log in.' });
}
