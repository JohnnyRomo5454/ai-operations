import { norm } from '@operations/assistant';
import { invoicesOf, type Event, type Store } from '@operations/engine';
import { allOrNothing, type Database } from './database.ts';

/** The most jobs that one search brings. */
const FOUND = 20;

/** The events of the company, in a file. Each one has its number, so two writers can never write the same one. */
export function sqliteStore(db: Database): Required<Store> & { find: (text: string) => Event[] } {
  const all = db.prepare('SELECT body FROM events WHERE job IS NULL OR job NOT IN (SELECT job FROM resting) ORDER BY seq');
  const add = db.prepare('INSERT INTO events (seq, at, job, who, type, body) VALUES (?, ?, ?, ?, ?, ?)');
  const ofJob = db.prepare('SELECT body FROM events WHERE job = ? ORDER BY seq');
  const rest = db.prepare('INSERT INTO resting (job, phone, invoices, words, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING');
  const byPhone = db.prepare('SELECT job FROM resting WHERE phone = ?');
  const byInvoice = db.prepare("SELECT job FROM resting WHERE invoices LIKE '% ' || ? || ' %'");
  const wake = db.prepare('DELETE FROM resting WHERE job = ?');
  const read = (rows: unknown[]): Event[] => (rows as { body: string }[]).map(({ body }) => JSON.parse(body) as Event);
  return {
    load: async () => read(all.all()),
    append: async (events) => allOrNothing(db, () => {
      for (const event of events) add.run(event.seq, event.at, event.job, event.by, event.type, JSON.stringify(event));
    }),
    rest: async (jobs) => allOrNothing(db, () => {
      for (const job of jobs) rest.run(job.id, job.phone, ` ${invoicesOf(job).join(' ')} `, norm([job.id, job.phone, job.name, job.address].filter(Boolean).join(' ')), job.changed);
    }),
    wake: async (who) => {
      const found = ('phone' in who ? byPhone.get(who.phone) : byInvoice.get(who.invoice)) as { job: string } | undefined;
      if (!found) return null;
      wake.run(found.job);
      return read(ofJob.all(found.job));
    },
    /** Everything about the resting jobs that have all these words, the last ones first. They go on resting. */
    find(text) {
      const words = norm(text).split(/\s+/).filter(Boolean).slice(0, 8);
      const where = words.map(() => "words LIKE ? ESCAPE '\\'").join(' AND ') || 'true';
      const found = db.prepare(`SELECT job FROM resting WHERE ${where} ORDER BY at DESC LIMIT ${FOUND}`).all(...words.map((word) => `%${word.replace(/[\\%_]/g, '\\$&')}%`)) as { job: string }[];
      return found.flatMap(({ job }) => read(ofJob.all(job)));
    },
  };
}
