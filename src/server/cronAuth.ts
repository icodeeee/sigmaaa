import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import { DomainError } from './domain';

export function requireCron(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new DomainError('Scheduler authentication is not configured.', 503);
  const actual = Buffer.from(req.headers.get('authorization') || '');
  const expected = Buffer.from('Bearer ' + secret);
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) throw new DomainError('Unauthorized', 401);
}
