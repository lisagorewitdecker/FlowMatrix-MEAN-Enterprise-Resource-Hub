export function assertProductionJwtSecrets(): void {
  if (process.env.NODE_ENV !== 'production') return;

  const accessSecret = process.env.JWT_ACCESS_SECRET;
  const refreshSecret = process.env.JWT_REFRESH_SECRET;
  const jwtSecrets = [
    ['JWT_ACCESS_SECRET', accessSecret, 'access_secret'],
    ['JWT_REFRESH_SECRET', refreshSecret, 'refresh_secret']
  ] as const;

  for (const [name, secret, defaultSecret] of jwtSecrets) {
    if (!secret || secret.trim().length < 32 || secret === defaultSecret) {
      throw new Error(`${name} must be set to a unique secret of at least 32 characters in production.`);
    }
  }

  if (accessSecret === refreshSecret) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different in production.');
  }
}