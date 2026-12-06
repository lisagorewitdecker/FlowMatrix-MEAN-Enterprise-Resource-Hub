import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from '@jest/globals';
import { globSync } from 'glob';

describe('glob absolute ignore security', () => {
  it('excludes absolute ignore patterns when the root contains braces', () => {
    const directory = mkdtempSync(join(tmpdir(), 'glob-ignore-'));
    try {
      const root = join(directory, 'root{7,8}');
      mkdirSync(root);
      writeFileSync(join(root, 'keep.txt'), '');
      writeFileSync(join(root, 'skip.log'), '');

      expect(globSync('*', { cwd: root, root, ignore: ['/skip.log'] })).toEqual(['keep.txt']);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('does not lock any vulnerable glob versions', () => {
    const lockfile = JSON.parse(readFileSync(resolve(process.cwd(), 'package-lock.json'), 'utf8')) as {
      packages: Record<string, { version?: string }>;
    };
    const versions = Object.entries(lockfile.packages)
      .filter(([name]) => name === 'node_modules/glob' || name.endsWith('/node_modules/glob'))
      .map(([, value]) => value.version);

    expect(versions.length).toBeGreaterThan(0);
    for (const version of versions) {
      expect(version).toMatch(/^\d+\.\d+\.\d+$/);
      const [major, minor, patch] = version!.split('.').map(Number);
      expect(major > 14 || (major === 14 && (minor > 0 || patch >= 6))).toBe(true);
    }
  });
});
