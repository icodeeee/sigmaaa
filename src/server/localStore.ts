import fs from 'node:fs/promises';
import path from 'node:path';
import type { LocalDatabase, StoredUser } from './seed';
import { createSeedDatabase } from './seed';
import type { User } from '@/lib/types';

let memoryFallback: LocalDatabase | null = null;
let writeQueue: Promise<unknown> = Promise.resolve();

function candidatePaths(): string[] {
  if (process.env.VERCEL) {
    return ['/tmp/sigma-data/db.json'];
  }
  return [
    path.join(process.cwd(), '.sigma-data', 'db.json'),
    '/tmp/sigma-data/db.json',
  ];
}

let resolvedPath: string | null = null;

async function ensureDbFile(): Promise<string | null> {
  if (
    process.env.SIGMA_REQUIRE_SUPABASE === 'true' &&
    process.env.VERCEL &&
    process.env.NODE_ENV === 'production'
  ) {
    throw new Error('Configure Supabase before running a Vercel production deployment.');
  }
  if (resolvedPath) return resolvedPath;

  for (const target of candidatePaths()) {
    try {
      await fs.mkdir(path.dirname(target), { recursive: true });
      // Verify directory is writable before committing to this path
      const probe = path.join(path.dirname(target), `.probe-${process.pid}`);
      await fs.writeFile(probe, '1', 'utf8');
      await fs.unlink(probe);
      try {
        await fs.access(target);
      } catch {
        const seed = createSeedDatabase();
        await fs.writeFile(target, JSON.stringify(seed, null, 2), 'utf8');
      }
      resolvedPath = target;
      return target;
    } catch {
      // Try next writable location
    }
  }
  return null;
}

export function stripPassword(user: StoredUser): User {
  const { passwordHash: _ignored, ...safe } = user;
  return safe;
}

export async function readLocalDb(): Promise<LocalDatabase> {
  const file = await ensureDbFile();
  if (!file) {
    if (!memoryFallback) memoryFallback = createSeedDatabase();
    return memoryFallback;
  }

  try {
    const raw = await fs.readFile(file, 'utf8');
    const parsed = JSON.parse(raw) as LocalDatabase;
    if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.tasks)) {
      throw new Error('Invalid DB shape');
    }
    return parsed;
  } catch {
    const seed = createSeedDatabase();
    await writeLocalDb(seed);
    return seed;
  }
}

export async function writeLocalDb(db: LocalDatabase): Promise<void> {
  const file = await ensureDbFile();
  if (!file) {
    memoryFallback = db;
    return;
  }
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 2), 'utf8');
  await fs.rename(tmp, file);
}

/**
 * Serializes read-modify-write mutations against the local DB to avoid race
 * conditions across parallel requests.
 */
export function mutateLocalDb<T>(
  mutator: (db: LocalDatabase) => Promise<T> | T,
): Promise<T> {
  const next = writeQueue.then(async () => {
    const db = await readLocalDb();
    const result = await mutator(db);
    await writeLocalDb(db);
    return result;
  });
  writeQueue = next.catch(() => undefined);
  return next;
}

export function nextUserId(db: LocalDatabase): string {
  db.counters.userSeq += 1;
  return `SG-${String(db.counters.userSeq).padStart(5, '0')}`;
}

export function nextTaskId(db: LocalDatabase): string {
  db.counters.taskSeq += 1;
  return `SG-T-${String(db.counters.taskSeq).padStart(6, '0')}`;
}

export function nextEventId(db: LocalDatabase): string {
  db.counters.eventSeq += 1;
  return `SG-E-${String(db.counters.eventSeq).padStart(6, '0')}`;
}
