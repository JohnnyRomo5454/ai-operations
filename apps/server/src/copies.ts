import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { dayAt, local, type Ms } from '@operations/engine';
import type { Database } from './database.ts';

const KEEP = 14;

/** Makes a whole copy of the database, that can be opened as it is. One for each day, and the last fourteen days stay. */
export function copyToday(db: Database, folder: string, now: Ms, zone: string): string {
  const { y, m, d } = local(now, zone);
  const place = join(folder, 'copies');
  mkdirSync(place, { recursive: true });
  const file = join(place, `operations-${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}.db`);
  rmSync(file, { force: true });
  db.prepare('VACUUM INTO ?').run(file);
  const all = readdirSync(place).filter((name) => /^operations-\d{4}-\d\d-\d\d\.db$/.test(name)).sort();
  for (const old of all.slice(0, -KEEP)) rmSync(join(place, old), { force: true });
  return file;
}

/** At three in the morning, when nobody works. */
export const nextCopy = (now: Ms, zone: string): Ms => {
  const today = dayAt(now, zone, 0, 3);
  return today > now ? today : dayAt(now, zone, 1, 3);
};
