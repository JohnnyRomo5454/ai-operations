import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Lang } from '@operations/engine';
import { Demo } from '../src/demo/demo.ts';
import { TRIALS } from '../src/demo/trials.ts';
import { browser, customer, until } from './open.ts';

beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-11-03T17:20:00Z') }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('Put it to the test: what the panel promises is what happens', () => {
  for (const lang of ['en', 'es'] as const satisfies Lang[]) {
    for (const trial of TRIALS) {
      test(`${trial.title.en} (${lang})`, async () => {
        browser();
        const demo = await Demo.open();
        const shown: (string | null)[] = [];
        void demo.bench.run(trial, { lang, show: (job) => shown.push(job) });
        await until(() => demo.bench.results[trial.id] !== undefined, 300);
        const checks = demo.bench.results[trial.id] ?? [];
        expect(checks.length).toBeGreaterThanOrEqual(2);
        expect(checks.filter(({ ok }) => !ok).map(({ text }) => text.en)).toEqual([]);
        expect(shown.length).toBeGreaterThan(0);
        expect(demo.bench.running).toBeNull();
      });
    }
  }

  test('they can go one after another, and twice, without starting again', async () => {
    browser();
    const demo = await Demo.open();
    for (const trial of [...TRIALS, ...TRIALS]) {
      delete demo.bench.results[trial.id];
      void demo.bench.run(trial, { lang: 'en', show: () => undefined });
      await until(() => demo.bench.results[trial.id] !== undefined, 300);
      expect(demo.bench.results[trial.id]?.filter(({ ok }) => !ok).map(({ text }) => `${trial.id}: ${text.en}`)).toEqual([]);
    }
  });

  test('starting again in the middle of one leaves nothing running', async () => {
    browser();
    const demo = await Demo.open();
    const before = demo.state.jobs.size;
    void demo.bench.run(TRIALS[0] ?? expect.fail(), { lang: 'en', show: () => undefined });
    await vi.advanceTimersByTimeAsync(3_000);
    void demo.restart();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(demo.state.jobs.size).toBe(before);
    expect(demo.bench.running).toBeNull();
    expect(demo.bench.results).toEqual({});
    expect(demo.touched).toBe(false);
  });
});

describe('the demo', () => {
  test('a whole job, from the first message to the payment', async () => {
    browser();
    const demo = await Demo.open();
    await customer(demo, 'Hi! I need three bedrooms painted');
    await customer(demo, 'Yes, the ceilings too');
    await customer(demo, 'Dana Whitfield, 48 Alder Street');
    const quote = demo.jobOf()?.open[0];
    expect(quote?.kind).toBe('quote');
    expect(demo.jobOf()?.quote?.total).toBe(168_000);
    void demo.settle(quote?.id ?? '', { how: 'approve' });
    await until(() => demo.thread().at(-1)?.card?.kind === 'quote');
    await customer(demo, 'Yes', { k: 'accept', version: 1 });
    await until(() => demo.thread().at(-1)?.card?.kind === 'times');
    await customer(demo, 'That day', { k: 'slot', start: demo.jobOf()?.slots[1]?.start ?? 0 });
    await until(() => demo.thread().at(-1)?.card?.kind === 'visit');
    const id = demo.jobOf()?.id ?? '';
    for (let step = 0; step < 4 && !demo.jobOf()?.open.length; step++) {
      void demo.jump((demo.nextMoment(id) ?? 0) + 1_000);
      await until(() => demo.hurry === 'no');
    }
    expect(demo.jobOf()?.open[0]?.kind).toBe('done');
    void demo.settle(demo.jobOf()?.open[0]?.id ?? '', { how: 'done' });
    await until(() => demo.thread().at(-1)?.card?.kind === 'invoice');
    void demo.pay(demo.jobOf()?.invoice?.number ?? 0, 168_000);
    await until(() => demo.jobOf()?.closed !== undefined);
    expect(demo.jobOf()?.closed?.as).toBe('paid');
    expect(demo.thread().at(-1)?.text).toContain('$1,680.00');
  });

  test('closing the page and coming back continues where it was, with the clock where it was', async () => {
    const page = browser();
    const demo = await Demo.open();
    await customer(demo, 'How much for a kitchen? Just the walls');
    void demo.jump(demo.now() + 26 * 3_600_000);
    await until(() => demo.hurry === 'no');
    const before = { now: demo.now(), log: demo.jobOf()?.log.length, thread: demo.thread().map(({ text }) => text) };
    page.leave();
    demo.engine.halt();
    const again = await Demo.open();
    expect(again.jobOf()?.log.length).toBe(before.log);
    expect(again.thread().map(({ text }) => text)).toEqual(before.thread);
    expect(Math.abs(again.now() - before.now)).toBeLessThan(2_000);
    expect(again.touched).toBe(true);
  });

  test('closing the page in the middle of a step finishes it once when it opens again', async () => {
    for (const moment of [200, 700, 1_300, 1_900, 2_300, 2_600, 3_000]) {
      const page = browser();
      const demo = await Demo.open();
      void demo.say('One door, please. Leo Grant, 12 Birch Avenue', { lang: 'en' });
      await vi.advanceTimersByTimeAsync(moment);
      page.leave();
      demo.engine.halt();
      const again = await Demo.open();
      await until(() => again.jobOf()?.quote?.sent !== undefined && again.busy.size === 0);
      expect(again.thread().filter(({ card }) => card?.kind === 'quote').length, `closed after ${moment} ms`).toBe(1);
    }
  });

  test('something unreadable in the storage starts a new demo instead of breaking the page', async () => {
    for (const bad of ['{', '{}', '{"events":[{"seq":1}],"offset":0,"phones":[],"box":{},"outbox":[],"ids":1}', 'null', '[]']) {
      const page = browser();
      page.saved.set('operations-demo-1', bad);
      const demo = await Demo.open();
      expect(demo.state.jobs.size).toBe(15);
    }
  });

  test('with the storage closed, it works the same', async () => {
    browser();
    vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('closed'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('closed'); } });
    const demo = await Demo.open();
    await customer(demo, 'Hi, I need 2 doors painted');
    expect(demo.thread().length).toBe(2);
  });

  test('with the messages cut, what is written waits in the phone and goes out later, once', async () => {
    browser();
    const demo = await Demo.open();
    demo.cut('messages');
    void demo.say('Hi, I need 2 doors painted', { lang: 'en' });
    await vi.advanceTimersByTimeAsync(4_000);
    expect(demo.jobOf()).toBeUndefined();
    expect(demo.outbox.length).toBe(1);
    void demo.mend('messages');
    await until(() => demo.thread().length === 2);
    expect(demo.outbox).toEqual([]);
    expect(demo.jobOf()?.messages.filter(({ from }) => from === 'customer').length).toBe(1);
  });
});
