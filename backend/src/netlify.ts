import mongoose from 'mongoose';
import serverless from 'serverless-http';
import { createApp } from './app';
import { assertProductionJwtSecrets } from './config';

if (!process.env.NODE_ENV && process.env.NETLIFY_DEV !== 'true') {
  process.env.NODE_ENV = 'production';
}

const expressHandler = serverless(createApp());
const FUNCTION_PATH_PREFIX = '/.netlify/functions/api';
let connectionPromise: ReturnType<typeof mongoose.connect> | undefined;

type FunctionResponse = {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
};

function serviceUnavailable(message: string): FunctionResponse {
  return {
    statusCode: 503,
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ success: false, message })
  };
}

async function connectToDatabase(mongoUri: string): Promise<void> {
  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(mongoUri, { serverSelectionTimeoutMS: 8000 })
      .catch((error: unknown) => {
        connectionPromise = undefined;
        throw error;
      });
  }

  await connectionPromise;
}

function normalizeFunctionPath(event: object): object {
  const path = (event as { path?: unknown }).path;
  if (
    typeof path !== 'string' ||
    (path !== FUNCTION_PATH_PREFIX && !path.startsWith(`${FUNCTION_PATH_PREFIX}/`))
  ) {
    return event;
  }

  return { ...event, path: `/api${path.slice(FUNCTION_PATH_PREFIX.length)}` };
}

export async function handler(event: object, context: object): Promise<FunctionResponse> {
  try {
    assertProductionJwtSecrets();
  } catch (error) {
    console.error('Netlify Function configuration error:', error);
    return serviceUnavailable('The API is temporarily unavailable. Please try again later.');
  }

  const mongoUri = process.env.MONGODB_URI?.trim();
  if (!mongoUri) {
    return serviceUnavailable('The API database is unavailable. Please try again later.');
  }

  try {
    await connectToDatabase(mongoUri);
  } catch (error) {
    console.error('Netlify Function could not connect to MongoDB:', error);
    return serviceUnavailable('The API database is unavailable. Please try again later.');
  }

  try {
    return await expressHandler(normalizeFunctionPath(event), context) as FunctionResponse;
  } catch (error) {
    console.error('Netlify Function request failed:', error);
    return {
      statusCode: 500,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        success: false,
        message: 'An unexpected API error occurred. Please try again later.'
      })
    };
  }
}