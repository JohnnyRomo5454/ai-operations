import { type Both, type Engine, type Job, type Ms, type Settlement, type Tap } from '@operations/engine';

/** Something that somebody does at a moment: a customer in their phone, or the owner in the screen. */
export type Act = { at: Ms } & (
  | { do: 'write'; text: Both }
  | { do: 'tap'; tap: Tap; text: Both }
  | { do: 'settle'; how: Settlement }
  | { do: 'pay' }
);
/** One customer. It goes on from what really happened: the day of the work comes from the calendar, and not from here. */
export type Script = { phone: string; play: (job: () => Job) => Generator<Act> };

/**
 * Makes the history of a company by living it: every message goes through the same engine that works later, with the clock
 * back in time. So the sample data can never say something that the system would not do.
 */
export async function play(scripts: readonly Script[], { engine, clock, until, write }: { engine: Engine; clock: { at: Ms }; until: Ms; write: (phone: string, key: string, text: Both) => void }): Promise<void> {
  let external = 0;
  const reach = async (at: Ms): Promise<void> => {
    await engine.run();
    for (let wake = engine.nextWake(); wake !== null && wake <= at; wake = engine.nextWake()) {
      clock.at = Math.max(clock.at, wake);
      await engine.run();
    }
    clock.at = Math.max(clock.at, at);
    await engine.run();
  };
  const jobOf = (phone: string): Job => {
    for (const job of engine.state.jobs.values()) if (job.phone === phone) return job;
    throw new Error(`Nobody has written from ${phone}`);
  };
  const open = scripts.map(({ phone, play: start }) => {
    const acts = start(() => jobOf(phone));
    return { phone, acts, next: acts.next() };
  });
  clock.at = Math.min(until, ...open.map(({ next }) => (next.done ? until : next.value.at)));

  for (;;) {
    let first: (typeof open)[number] | undefined;
    for (const one of open) if (!one.next.done && one.next.value.at <= until && (!first || first.next.done || one.next.value.at < first.next.value.at)) first = one;
    if (!first || first.next.done) break;
    const { phone, next: { value: act } } = first;
    await reach(act.at);
    if (act.do === 'write' || act.do === 'tap') {
      const key = `sample-${++external}`;
      write(phone, key, act.text);
      await engine.receive({ from: phone, text: act.text.en, alt: act.text, external: key, lang: 'en', tap: act.do === 'tap' ? act.tap : undefined });
    } else {
      const job = jobOf(phone);
      if (act.do === 'pay' && job.invoice) await engine.pay({ external: `sample-${++external}`, number: job.invoice.number, amount: job.invoice.total });
      const decision = job.open[0];
      if (act.do === 'settle' && decision) await engine.settle(decision.id, act.how);
    }
    // The next step may depend on what this one causes.
    await reach(clock.at + (engine.state.rules.waitSeconds + 1) * 1_000);
    first.next = first.acts.next();
  }
  await reach(until);
}
