import { randomBytes } from 'node:crypto';
import { freeCrew, freeSlots, type Booked, type Company, type Ms, type Services, type Slot } from '@operations/engine';
import { allOrNothing, type Database } from './database.ts';

/*
 * What the company keeps in its own database: the calendar of its crews and its invoices. To use the ones of another
 * service instead, write the same functions for it: the engine does not know the difference.
 */

type Row = { key: string; ref: string; crew: number; starts: number; ends: number };

export function calendar(db: Database, company: Company): Services['calendar'] {
  const known = db.prepare('SELECT ref FROM bookings WHERE key = ?');
  const active = db.prepare('SELECT crew, starts, ends FROM bookings WHERE cancelled IS NULL AND ends > ?');
  const last = db.prepare('SELECT count(*) AS n FROM bookings');
  const add = db.prepare('INSERT INTO bookings (key, ref, crew, starts, ends, title, address) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const remove = db.prepare('UPDATE bookings SET cancelled = ? WHERE (ref = ? OR key = ?) AND cancelled IS NULL');
  const booked = (since: Ms): Booked[] => (active.all(since) as Pick<Row, 'crew' | 'starts' | 'ends'>[]).map(({ crew, starts, ends }) => ({ crew, slot: { start: starts, end: ends } satisfies Slot }));

  return {
    free: async (search) => freeSlots(company, booked(search.from), search),
    book: async ({ key, slot, title, address }) => allOrNothing(db, () => {
      const before = known.get(key) as { ref: string } | undefined;
      if (before) return { ref: before.ref, repeated: true };
      // Looked at again, inside the same write: between the offer and the answer, somebody else may have taken the day.
      const crew = freeCrew(slot, booked(slot.start), company.crews);
      if (crew === null) return { taken: true as const };
      const ref = `CAL-${(last.get() as { n: number }).n + 1}`;
      add.run(key, ref, crew, slot.start, slot.end, title, address);
      return { ref };
    }),
    cancel: async (which) => void remove.run(Date.now(), 'ref' in which ? which.ref : null, 'booking' in which ? which.booking : null),
  };
}

export function invoices(db: Database, now: () => Ms): Services['payments'] {
  const known = db.prepare('SELECT ref FROM invoices WHERE key = ?');
  const add = db.prepare('INSERT INTO invoices (key, number, ref, total, at) VALUES (?, ?, ?, ?, ?)');
  return {
    invoice: async ({ key, number, total }) => allOrNothing(db, () => {
      const before = known.get(key) as { ref: string } | undefined;
      if (before) return { ref: before.ref, repeated: true };
      const ref = `INV-${number}`;
      add.run(key, number, ref, total, now());
      return { ref };
    }),
  };
}

/** The page of each customer: a long name that cannot be guessed. */
export function doors(db: Database): { of(job: string): string; open(token: string): string | null } {
  const known = db.prepare('SELECT token FROM doors WHERE job = ?');
  const add = db.prepare('INSERT INTO doors (job, token) VALUES (?, ?)');
  const find = db.prepare('SELECT job FROM doors WHERE token = ?');
  return {
    of(job) {
      const before = known.get(job) as { token: string } | undefined;
      if (before) return before.token;
      const token = randomBytes(18).toString('base64url');
      add.run(job, token);
      return token;
    },
    open: (token) => (find.get(token) as { job: string } | undefined)?.job ?? null,
  };
}
export type Doors = ReturnType<typeof doors>;
