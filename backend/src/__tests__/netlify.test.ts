import { afterEach, describe, expect, it, jest } from '@jest/globals';
import mongoose from 'mongoose';
import { handler } from '../netlify';

type FunctionResponse = {
  statusCode: number;
  body: string;
};

function functionEvent(path: string) {
  return {
    httpMethod: 'POST',
    path,
    headers: { 'content-type': 'application/json' },
    multiValueHeaders: {},
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    pathParameters: null,
    stageVariables: null,
    requestContext: { identity: { sourceIp: '127.0.0.1' }, requestId: 'test-request' },
    body: '{}',
    isBase64Encoded: false
  };
}

function responseBody(response: FunctionResponse): Record<string, unknown> {
  return JSON.parse(response.body) as Record<string, unknown>;
}

describe('Netlify API function', () => {
  const originalMongoUri = process.env.MONGODB_URI;

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalMongoUri === undefined) {
      delete process.env.MONGODB_URI;
    } else {
      process.env.MONGODB_URI = originalMongoUri;
    }
  });

  it('returns 503 without trying to connect when MONGODB_URI is missing', async () => {
    process.env.MONGODB_URI = '';
    const connect = jest.spyOn(mongoose, 'connect');

    const response = await handler(functionEvent('/api/auth/login'), {}) as FunctionResponse;

    expect(response.statusCode).toBe(503);
    expect(responseBody(response).success).toBe(false);
    expect(connect).not.toHaveBeenCalled();
  });

  it('retries failed MongoDB connections, normalizes function paths, and reuses a successful connection', async () => {
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/netlify-test';
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const connect = jest.spyOn(mongoose, 'connect')
      .mockRejectedValueOnce(new Error('database unavailable'))
      .mockResolvedValue(mongoose);

    const failed = await handler(functionEvent('/api/auth/login'), {}) as FunctionResponse;
    expect(failed.statusCode).toBe(503);

    const functionPath = await handler(
      functionEvent('/.netlify/functions/api/auth/login'),
      {}
    ) as FunctionResponse;
    expect(functionPath.statusCode).toBe(400);
    expect(responseBody(functionPath).message).toBe('Email and password are required.');

    const apiPath = await handler(functionEvent('/api/auth/login'), {}) as FunctionResponse;
    expect(apiPath.statusCode).toBe(400);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(connect).toHaveBeenLastCalledWith('mongodb://127.0.0.1:27017/netlify-test', {
      serverSelectionTimeoutMS: 8000
    });
  });
});