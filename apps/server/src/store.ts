import type { Event, Store } from '@operations/engine';
import { allOrNothing, type Database } from './database.ts';

/** The events of the company, in a file. Each one has its number, so two writers can never write the same one. */
export function sqliteStore(db: Database): Store {
  const all = db.prepare('SELECT body FROM events ORDER BY seq');
  const add = db.prepare('INSERT INTO events (seq, at, job, who, type, body) VALUES (?, ?, ?, ?, ?, ?)');
  return {
    load: async () => (all.all() as { body: string }[]).map(({ body }) => JSON.parse(body) as Event),
    append: async (events) => allOrNothing(db, () => {
      for (const event of events) add.run(event.seq, event.at, event.job, event.by, event.type, JSON.stringify(event));
    }),
  };
}
