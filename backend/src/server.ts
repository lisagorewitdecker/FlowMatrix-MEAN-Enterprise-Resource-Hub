import dotenv from 'dotenv';
dotenv.config();
import express from 'express';
import type { Server } from 'node:http';
import mongoose from 'mongoose';
import { createApp } from './app';
import { assertProductionJwtSecrets } from './config';

export async function startServer(): Promise<Server> {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error('MONGODB_URI environment variable is required.');
  }

  const port = Number(process.env.PORT ?? '5000');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }

  assertProductionJwtSecrets();
  if (process.env.NODE_ENV === 'production') {
    const jwtSecrets = [
      ['JWT_ACCESS_SECRET', process.env.JWT_ACCESS_SECRET, 'access_secret'],
      ['JWT_REFRESH_SECRET', process.env.JWT_REFRESH_SECRET, 'refresh_secret']
    ] as const;

    for (const [name, secret, defaultSecret] of jwtSecrets) {
      if (!secret || secret.trim().length < 32 || secret === defaultSecret) {
        throw new Error(`${name} must be set to a unique secret of at least 32 characters in production.`);
      }
    }
  }

  await mongoose.connect(mongoUri);

  const server = createApp().listen(port);
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve).once('error', reject);
  });

  return server;
}

if (require.main === module) {
  void startServer().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
