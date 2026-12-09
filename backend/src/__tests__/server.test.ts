import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import mongoose from 'mongoose';
import { startServer } from '../server';

describe('API server configuration', () => {
	afterEach(() => {
		jest.restoreAllMocks();
		restoreEnvironment('MONGODB_URI', originalEnvironment.MONGODB_URI);
		restoreEnvironment('PORT', originalEnvironment.PORT);
		restoreEnvironment('NODE_ENV', originalEnvironment.NODE_ENV);
		restoreEnvironment('JWT_ACCESS_SECRET', originalEnvironment.JWT_ACCESS_SECRET);
		restoreEnvironment('JWT_REFRESH_SECRET', originalEnvironment.JWT_REFRESH_SECRET);
	});

	const originalEnvironment = {
		MONGODB_URI: process.env.MONGODB_URI,
		PORT: process.env.PORT,
		NODE_ENV: process.env.NODE_ENV,
		JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET,
		JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET
	};

	function restoreEnvironment(name: string, value: string | undefined) {
		if (value === undefined) {
			delete process.env[name];
		} else {
			process.env[name] = value;
		}
	}

	it('starts the compiled server entry point through the npm script', () => {
		const packageJson = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as {
			scripts: { start: string };
		};
		const compiledServer = resolve(process.cwd(), 'dist/server.js');

		expect(packageJson.scripts.start).toBe('node dist/server.js');
		expect(existsSync(compiledServer)).toBe(true);

		const result = spawnSync('npm', ['start'], {
			cwd: process.cwd(),
			env: { ...process.env, MONGODB_URI: '', PORT: '5000' },
			encoding: 'utf8',
			timeout: 10_000
		});

		expect(result.error).toBeUndefined();
		expect(result.status).toBe(1);
		expect(`${result.stdout}\n${result.stderr}`).toContain('MONGODB_URI environment variable is required.');
	});

	it('requires a MongoDB connection string before connecting', async () => {
		process.env.MONGODB_URI = '';
		const connect = jest.spyOn(mongoose, 'connect');

		await expect(startServer()).rejects.toThrow('MONGODB_URI environment variable is required.');
		expect(connect).not.toHaveBeenCalled();
	});

	it('rejects a port outside the valid range before connecting', async () => {
		process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/test';
		process.env.PORT = '65536';
		const connect = jest.spyOn(mongoose, 'connect');

		await expect(startServer()).rejects.toThrow('PORT must be an integer between 1 and 65535.');
		expect(connect).not.toHaveBeenCalled();
	});

	it.each(['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const)('rejects a missing production %s before connecting', async (name) => {
		process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/test';
		process.env.PORT = '5000';
		process.env.NODE_ENV = 'production';
		process.env.JWT_ACCESS_SECRET = 'a'.repeat(32);
		process.env.JWT_REFRESH_SECRET = 'b'.repeat(32);
		delete process.env[name];
		const connect = jest.spyOn(mongoose, 'connect');

		await expect(startServer()).rejects.toThrow(`${name} must be set to a unique secret of at least 32 characters in production.`);
		expect(connect).not.toHaveBeenCalled();
	});

	it('rejects the built-in JWT secrets in production before connecting', async () => {
		process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/test';
		process.env.PORT = '5000';
		process.env.NODE_ENV = 'production';
		process.env.JWT_ACCESS_SECRET = 'access_secret';
		process.env.JWT_REFRESH_SECRET = 'refresh_secret';
		const connect = jest.spyOn(mongoose, 'connect');

		await expect(startServer()).rejects.toThrow('JWT_ACCESS_SECRET must be set to a unique secret of at least 32 characters in production.');
		expect(connect).not.toHaveBeenCalled();
	});

	it('accepts strong production JWT secrets and proceeds to MongoDB connection', async () => {
		const uri = 'mongodb://127.0.0.1:27017/test';
		const connectionError = new Error('database unavailable');
		process.env.MONGODB_URI = uri;
		process.env.PORT = '5000';
		process.env.NODE_ENV = 'production';
		process.env.JWT_ACCESS_SECRET = 'a'.repeat(32);
		process.env.JWT_REFRESH_SECRET = 'b'.repeat(32);
		const connect = jest.spyOn(mongoose, 'connect').mockRejectedValue(connectionError);

		await expect(startServer()).rejects.toBe(connectionError);
		expect(connect).toHaveBeenCalledWith(uri);
	});

	it('surfaces MongoDB connection failures without starting the listener', async () => {
		const uri = 'mongodb://127.0.0.1:27017/test';
		const connectionError = new Error('database unavailable');
		process.env.MONGODB_URI = uri;
		process.env.PORT = '5000';
		const connect = jest.spyOn(mongoose, 'connect').mockRejectedValue(connectionError);

		await expect(startServer()).rejects.toBe(connectionError);
		expect(connect).toHaveBeenCalledWith(uri);
	});
});