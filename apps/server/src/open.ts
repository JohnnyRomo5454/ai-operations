import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import type { Server } from 'node:http';
import { join } from 'node:path';
import { makeReader, voice, type Words } from '@operations/assistant';
import { DAY, Engine, local, type Company, type Services } from '@operations/engine';
import { Budget } from './budget.ts';
import { claude } from './claude.ts';
import { copyToday, nextCopy } from './copies.ts';
import { notes as notesOf, openDatabase } from './database.ts';
import { httpMessages, printedMessages } from './messages.ts';
import { calendar, doors as doorsOf, invoices } from './office.ts';
import { createOffice } from './server.ts';
import { Sessions } from './sessions.ts';
import type { Settings } from './settings.ts';
import { sqliteStore } from './store.ts';
import { telegram } from './telegram.ts';
import { twilioMessages } from './twilio.ts';

export type Around = {
  company: Company;
  words: Words;
  fetch: typeof globalThis.fetch;
  now: () => number;
  print: (line: string) => void;
  /** Changes a service in the tests. */
  services?: Partial<Services>;
};

/** A job that ended this long ago leaves the memory. It stays in the database, and comes back if the customer writes. */
const RESTS_AFTER = 30 * DAY;

export type Office = { server: Server; engine: Engine; go: () => void; close: () => Promise<void> };

/** Puts together the engine, the database and the outside, from the settings. */
export async function openOffice(settings: Settings, { company, words, fetch, now, print, services: other }: Around): Promise<Office> {
  mkdirSync(settings.folder, { recursive: true });
  const db = openDatabase(join(settings.folder, 'operations.db'));
  const notes = notesOf(db);
  const doors = doorsOf(db);
  const link = (job: string): string => `${settings.url}/c/${doors.of(job)}`;
  const report = (problem: unknown): void => print(JSON.stringify({ at: new Date(now()).toISOString(), problem: problem instanceof Error ? problem.message : 'unknown' }));
  const gone = new AbortController();

  const phone = settings.telegram && telegram({
    ...settings.telegram, lang: settings.lang, url: settings.url, db, notes, fetch,
    state: () => engine.state,
    settle: async (decision, settlement) => { const done = await engine.settle(decision, settlement); go(); return done; },
    report,
    wait: (ms, signal) => new Promise((resolve) => { const timer = setTimeout(resolve, ms); signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true }); }),
  });
  const reader = makeReader(words);
  const services: Services = {
    ai: settings.ai ? claude({ ...settings.ai, fetch, budget: new Budget({ notes, dollarsPerDay: settings.ai.dollarsPerDay, today: () => { const { y, m, d } = local(now(), company.timeZone); return `${y}-${m}-${d}`; } }) }) : { read: async (input) => reader(input) },
    messages: settings.twilio ? twilioMessages({ ...settings.twilio, db, fetch, link, ...(settings.url.startsWith('https://') ? { tell: `${settings.url}/hooks/twilio` } : {}) }) : settings.messages ? httpMessages({ url: settings.messages, secret: settings.secret, fetch, link }) : printedMessages({ db, print, link }),
    calendar: calendar(db, company),
    payments: invoices(db, now),
    // Without a bot, what waits for the owner is seen in the screens, and nowhere else.
    alerts: phone?.alerts ?? { tell: async ({ key }) => ({ ref: key }) },
    ...other,
  };
  const store = sqliteStore(db);
  const engine: Engine = await Engine.open({ company, store, services, voice, now, id: randomUUID, together: 8, report });

  await engine.rest(now() - RESTS_AFTER);

  let timer: NodeJS.Timeout | undefined;
  let copyAt = nextCopy(now(), company.timeZone);
  /** Lets the agents work, and comes back when there is something else to do. Every minute at least, in case the clock changed. */
  const go = (): void => {
    clearTimeout(timer);
    if (engine.halted) return;
    if (now() >= copyAt) {
      copyAt = nextCopy(now(), company.timeZone);
      try { copyToday(db, settings.folder, now(), company.timeZone); } catch (problem) { report(problem); }
      engine.rest(now() - RESTS_AFTER).catch(report);
    }
    engine.run().catch(report).finally(() => {
      clearTimeout(timer);
      if (!engine.halted) timer = setTimeout(go, Math.min(60_000, Math.max(50, (engine.nextWake() ?? Infinity) - now())));
    });
  };

  const server = createOffice({
    engine, sessions: new Sessions({ db, password: settings.password, now }), doors, screens: settings.screens, go,
    secret: settings.secret, twilio: settings.twilio?.token, url: settings.url, lang: settings.lang, proxy: settings.proxy,
    older: store.find,
    log: ({ status, method, path, ms }) => { if (status >= 400 || method === 'POST') print(JSON.stringify({ at: new Date(now()).toISOString(), status, method, path, ms })); },
  });

  void phone?.listen(gone.signal);
  go();
  return {
    server, engine, go,
    async close() {
      gone.abort();
      clearTimeout(timer);
      engine.halt();
      server.closeAllConnections();
      await new Promise<void>((resolve) => { if (server.listening) server.close(() => resolve()); else resolve(); });
      db.close();
    },
  };
}
