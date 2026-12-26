/**
 * Makes the database of a company with a long history, by living it with a clock that runs: `node tools/year.ts <folder> <jobs> <days>`.
 * It is for measuring: how long the server takes to open, how much memory it needs, and what a screen has to download.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { voice } from '@operations/assistant';
import { DAY, Engine, HOUR, MINUTE, type Company, type Job, type Reading } from '@operations/engine';
import { Sandbox } from '@operations/sandbox';
import { openDatabase } from '../apps/server/src/database.ts';
import { calendar, invoices } from '../apps/server/src/office.ts';
import { sqliteStore } from '../apps/server/src/store.ts';
import { larkmere } from '../companies/larkmere.ts';

const [folder = '.data/year', jobs = 6_000, days = 365] = [process.argv[2], Number(process.argv[3] ?? 6_000), Number(process.argv[4] ?? 365)];
const company: Company = { ...larkmere, crews: 60 };
const until = Date.now();
const start = until - days * DAY;
let now = start;
let seed = 20_270_105;
/** The same numbers every time. */
const random = (): number => { seed = (seed * 48_271) % 2_147_483_647; return seed / 2_147_483_647; };

// The reading is written in the message, so that no time goes into understanding it.
const box = new Sandbox({ company, now: () => now, read: ({ fresh }) => fresh.map(({ text }) => JSON.parse(text) as Reading).reduce((all, one) => ({ ...all, ...one, asks: [...all.asks, ...one.asks] })) });
mkdirSync(folder, { recursive: true });
const db = openDatabase(join(folder, 'operations.db'));
// Without waiting for the disk: if the power is cut here, the tool starts again.
db.exec('PRAGMA synchronous = OFF');
let ids = 0;
const engine = await Engine.open({ company, store: sqliteStore(db), services: { ...box.services, calendar: calendar(db, company), payments: invoices(db, () => now) }, voice, now: () => now, id: () => `y${++ids}`, together: 16 });

type Plan = { at: number; phone: string; step: number; kind: number; rooms: number };
const plans: Plan[] = Array.from({ length: jobs }, (_one, n) => ({ at: start + Math.floor(random() * days) * DAY + Math.floor((8 + random() * 10) * HOUR), phone: `+1555${String(1_000_000 + n)}`, step: 0, kind: random(), rooms: 1 + Math.floor(random() * 2) })).sort((a, b) => a.at - b.at);
const byPhone = new Map<string, string>();
const jobOf = (phone: string): Job | undefined => engine.state.jobs.get(byPhone.get(phone) ?? '');
const queue: Plan[] = [];
const later = (plan: Plan, ms: number): void => { plan.at = now + ms; queue.push(plan); };
let external = 0;
const says = async (plan: Plan, reading: Reading): Promise<void> => { const result = await engine.receive({ from: plan.phone, text: JSON.stringify(reading), external: `y-${++external}`, lang: 'en' }); if (result) byPhone.set(plan.phone, result.job); };

async function act(plan: Plan): Promise<void> {
  const job = jobOf(plan.phone);
  plan.step += 1;
  if (plan.step === 1) { await says(plan, { want: { items: [{ id: 'bedroom', qty: plan.rooms }], flags: {}, other: [], vague: false }, asks: plan.kind > 0.7 ? [{ k: 'topic', id: 'warranty' }] : [] }); return later(plan, 5 * MINUTE); }
  if (plan.step === 2) { await says(plan, { want: { items: [], flags: { ceilings: false }, other: [], vague: false }, name: `Customer ${plan.phone.slice(-4)}`, address: `${plan.phone.slice(-3)} Alder Street`, asks: [] }); return later(plan, 2 * HOUR); }
  if (!job || job.closed) return;
  if (job.open[0]) { await engine.settle(job.open[0].id, { how: job.open[0].kind === 'done' ? 'done' : job.open[0].kind === 'person' ? 'let' : 'approve' }); return later(plan, HOUR); }
  if (job.quote?.sent !== undefined && job.quote.accepted === undefined) {
    if (plan.kind < 0.22) return;
    if (plan.kind < 0.3) return says(plan, { asks: [{ k: 'decline' }] });
    await engine.receive({ from: plan.phone, text: 'accept', external: `y-${++external}`, lang: 'en', tap: { k: 'accept', version: job.quote.version } });
    return later(plan, 10 * MINUTE);
  }
  if (job.slots.length > 0) { await engine.receive({ from: plan.phone, text: 'slot', external: `y-${++external}`, lang: 'en', tap: { k: 'slot', start: job.slots[0]?.start ?? 0 } }); return later(plan, HOUR); }
  if (job.visit && job.done === undefined) return later(plan, Math.max(HOUR, job.visit.slot.end + 20 * MINUTE - now));
  if (job.invoice) { await engine.pay({ external: `y-${++external}`, number: job.invoice.number, amount: job.invoice.total }); return; }
  later(plan, HOUR);
}

const begun = performance.now();
let night = start;
for (;;) {
  // As the server does each night: what ended more than thirty days ago rests.
  if (now > night) { night += DAY; await engine.rest(now - 30 * DAY); }
  const next = [plans[0]?.at ?? Infinity, engine.nextWake() ?? Infinity];
  let at = -1;
  for (let i = 0; i < queue.length; i++) if (at < 0 || (queue[i]?.at ?? 0) < (queue[at]?.at ?? 0)) at = i;
  const queued = at < 0 ? Infinity : (queue[at]?.at ?? Infinity);
  const moment = Math.min(...next, queued);
  if (moment > until) break;
  now = Math.max(now, moment);
  if (queued === moment) await act(queue.splice(at, 1)[0] as Plan);
  else if (plans[0]?.at === moment) await act(plans.shift() as Plan);
  now += 1_100;
  await engine.run();
}
const count = (sql: string): number => (db.prepare(sql).get() as { n: number }).n;
console.log(`${count("SELECT count(*) AS n FROM events WHERE type = 'opened'")} jobs, ${count('SELECT count(*) AS n FROM resting')} at rest, ${count('SELECT count(*) AS n FROM events')} events, ${(count('SELECT sum(length(body)) AS n FROM events') / 1e6).toFixed(1)} MB, in ${((performance.now() - begun) / 1000).toFixed(1)} s`);
db.close();
