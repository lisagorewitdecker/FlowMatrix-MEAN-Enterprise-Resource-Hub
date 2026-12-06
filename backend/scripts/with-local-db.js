/*
 * Runs a backend command with a MongoDB connection available.
 *
 * - If MONGODB_URI is set (env or backend/.env), the command runs unchanged (Docker, CI, your own MongoDB).
 * - Otherwise (local development only) a MongoDB server is started from the mongodb-memory-server
 *   binary, storing its data in backend/.mongo-data so it survives restarts, and the demo data is
 *   seeded on first run.
 *
 * Usage: node scripts/with-local-db.js <command> [args...]
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const backendDir = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(backendDir, '.env'), quiet: true });

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error('Usage: node scripts/with-local-db.js <command> [args...]');
  process.exit(1);
}

const LOCAL_MONGO_VERSION = '7.0.24';
const dataDir = path.join(backendDir, '.mongo-data');

function run(cmd, cmdArgs, env) {
  const child = spawn(cmd, cmdArgs, { cwd: backendDir, env, stdio: 'inherit', shell: process.platform === 'win32' });
  return child;
}

// mongod writes its PID into mongod.lock while it runs and empties the file on a clean shutdown
function findRunningMongo() {
  let pid;
  try {
    pid = Number.parseInt(fs.readFileSync(path.join(dataDir, 'mongod.lock'), 'utf8').trim(), 10);
  } catch {
    return undefined;
  }
  if (!Number.isInteger(pid) || pid <= 0) {
    return undefined;
  }
  try {
    process.kill(pid, 0);
  } catch (error) {
    if (error.code !== 'EPERM') {
      return undefined;
    }
  }
  if (process.platform !== 'win32') {
    const ps = spawnSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8' });
    if (ps.status !== 0 || !/mongod/.test(ps.stdout)) {
      return undefined;
    }
  }
  return pid;
}

async function startLocalMongo() {
  const runningPid = findRunningMongo();
  if (runningPid) {
    throw new Error(
      `[local-db] Another local MongoDB (PID ${runningPid}) is already using ${dataDir}.\n` +
        '[local-db] FlowMatrix is probably already running (http://localhost:4200) in another terminal or IDE run.\n' +
        `[local-db] Stop that copy (Ctrl+C in its terminal, or "kill ${runningPid}") and try again.`
    );
  }

  let MongoMemoryServer;
  try {
    ({ MongoMemoryServer } = require('mongodb-memory-server'));
  } catch {
    throw new Error(
      'MONGODB_URI is not set and mongodb-memory-server is not installed. ' +
        'Run "npm install" in backend/ or set MONGODB_URI in backend/.env.'
    );
  }

  fs.mkdirSync(dataDir, { recursive: true });
  const port = Number(process.env.LOCAL_MONGO_PORT ?? '27018');
  console.log(`[local-db] Starting MongoDB ${LOCAL_MONGO_VERSION} (data: ${path.relative(process.cwd(), dataDir) || dataDir})...`);
  const server = await MongoMemoryServer.create({
    binary: { version: LOCAL_MONGO_VERSION },
    instance: { dbPath: dataDir, storageEngine: 'wiredTiger', port }
  });
  return server;
}

async function isDatabaseEmpty(uri) {
  const mongoose = require('mongoose');
  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const users = await connection.db.collection('users').estimatedDocumentCount();
    return users === 0;
  } finally {
    await connection.close();
  }
}

async function main() {
  const env = { ...process.env };
  let mongoServer;

  if (!env.MONGODB_URI) {
    if (env.NODE_ENV === 'production') {
      throw new Error('MONGODB_URI environment variable is required.');
    }
    mongoServer = await startLocalMongo();
    env.MONGODB_URI = `${mongoServer.getUri().replace(/\/$/, '')}/flowmatrix`;
    console.log(`[local-db] MongoDB ready at ${env.MONGODB_URI}`);

    const isSeedCommand = args.some((arg) => arg.endsWith('seed.ts'));
    if (!isSeedCommand && (await isDatabaseEmpty(env.MONGODB_URI))) {
      console.log('[local-db] Empty database, seeding demo data...');
      const seed = spawnSync(
        process.execPath,
        [require.resolve('ts-node/dist/bin.js'), 'src/scripts/seed.ts'],
        { cwd: backendDir, env, stdio: 'inherit' }
      );
      if (seed.status !== 0) {
        console.warn('[local-db] Seeding failed; continuing with an empty database.');
      }
    }
  }

  const stopMongo = async () => {
    if (mongoServer) {
      const server = mongoServer;
      mongoServer = undefined;
      await server.stop({ doCleanup: false }).catch(() => undefined);
    }
  };

  const child = run(command, args, env);
  const forward = (signal) => {
    if (!child.killed) {
      child.kill(signal);
    }
  };
  process.on('SIGINT', forward);
  process.on('SIGTERM', forward);

  child.on('exit', async (code, signal) => {
    await stopMongo();
    process.exit(code ?? (signal ? 1 : 0));
  });
  child.on('error', async (error) => {
    console.error(error.message);
    await stopMongo();
    process.exit(1);
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
