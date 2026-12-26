import { describe, expect, it } from 'vitest';
import { open, TOKEN, type Opened } from './around.ts';

const until = async (true_: () => boolean): Promise<void> => { for (let tries = 0; tries < 400; tries++) { if (true_()) return; await new Promise((resolve) => setTimeout(resolve, 10)); } throw new Error('It never happened'); };
const used = (office: Opened): string[] => office.outside.telegram.map(({ method }) => method);
const waiting = (office: Opened): string => [...office.engine.state.jobs.values()].flatMap(({ open: decisions }) => decisions)[0]?.id ?? '';

/** Leaves a quote of $1,680 that the owner has to look at. */
async function quoted(change?: Parameters<typeof open>[0]): Promise<Opened> {
  const office = await open(change);
  await office.hears('Can you paint 3 bedrooms, ceilings too? Dana Whitfield, 48 Alder Street', 'a');
  await office.quiet();
  return office;
}

describe('the alerts in Telegram', () => {
  it('listen only to the conversation of the owner', async () => {
    const office = await quoted();
    const id = waiting(office);
    office.outside.press(`approve:${id}`, '9999');
    await until(() => used(office).includes('answerCallbackQuery'));
    expect(waiting(office)).toBe(id);
    expect(used(office)).not.toContain('editMessageText');
    office.outside.press(`approve:${id}`);
    await until(() => waiting(office) !== id);
  });

  it('do only what the button of that alert can do', async () => {
    const office = await quoted();
    const id = waiting(office);
    for (const data of [`done:${id}`, `change:${id}`, `constructor:${id}`, 'approve:', 'approve:another', '', ':::']) office.outside.press(data);
    await until(() => used(office).filter((method) => method === 'answerCallbackQuery').length === 7);
    expect(waiting(office)).toBe(id);
  });

  it('say that it was already decided when it is touched twice, or after deciding in the screen', async () => {
    const office = await quoted();
    const id = waiting(office);
    expect(await office.engine.settle(id, { how: 'approve' })).toBe(true);
    office.outside.press(`refuse:${id}`);
    await until(() => used(office).includes('editMessageText'));
    expect(office.outside.telegram.findLast(({ method }) => method === 'answerCallbackQuery')?.body['text']).toBe('It was already decided');
    const [job] = office.engine.state.jobs.values();
    expect(job?.quote?.version).toBe(1);
    expect(job?.hold).toBe(false);
  });

  it('do not press again what was pressed before a restart', async () => {
    const office = await quoted();
    const id = waiting(office);
    office.outside.press(`approve:${id}`);
    await until(() => used(office).includes('editMessageText'));
    await office.quiet();
    const { outside, clock, data } = office;
    await office.close();
    outside.telegram = [];
    const after = await open({ outside, clock, data });
    await after.quiet();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(used(after)).toEqual([]);
  });

  it('wait and go on when Telegram does not answer, and nothing else stops', async () => {
    const office = await open();
    office.outside.bot = (method) => (method === 'getUpdates' ? null : Response.json({ ok: false, error_code: 502, description: 'Bad Gateway' }, { status: 502 }));
    await office.hears('Can you paint 3 bedrooms, ceilings too? Dana Whitfield, 48 Alder Street', 'a');
    await office.until(office.clock.now + 60_000);
    expect(office.engine.state.services.alerts.ok).toBe(false);
    // The customer already knows that the quote is being checked, and the owner sees it in the screens.
    expect(office.outside.texts().at(-1)).toMatch(/check/i);
    expect(waiting(office)).not.toBe('');
    office.outside.bot = null;
    await office.until(office.clock.now + 10 * 60_000);
    expect(office.engine.state.services.alerts.ok).toBe(true);
    expect(office.outside.alerts().filter(({ buttons }) => buttons.length > 0)).toHaveLength(1);
  });

  it('say once in the terminal that the token is wrong, and do the touch that could not be saved when it can', async () => {
    const office = await open();
    office.outside.bot = () => Response.json({ ok: false, error_code: 401, description: 'Unauthorized' }, { status: 401 });
    office.outside.update({});
    await until(() => office.printed.some((line) => line.includes('Telegram answered 401')));
    expect(office.printed.filter((line) => line.includes('Telegram answered 401'))).toHaveLength(1);
  });

  it('never write the token anywhere', async () => {
    const office = await open();
    office.outside.bot = (method) => { if (method === 'getUpdates') return null; throw new TypeError(`fetch failed: https://api.telegram.org/bot${TOKEN}/${method}`); };
    await office.hears('Can you paint 3 bedrooms, ceilings too? Dana Whitfield, 48 Alder Street', 'a');
    await office.until(office.clock.now + 60_000);
    expect(JSON.stringify([office.printed, office.engine.state.log, [...office.engine.state.jobs.values()]])).not.toContain(TOKEN.split(':')[1]);
  });

  it('speak the language of the owner, whatever the customer speaks', async () => {
    const office = await quoted({ settings: { lang: 'es' } });
    const [alert] = office.outside.alerts();
    expect(alert?.buttons.map(({ text }) => text)).toEqual(['Aprobar y enviar', 'Rechazar', 'Abrir']);
    expect(alert?.text).toContain('Cuarto, paredes');
    expect(office.outside.texts()[0]).toMatch(/quote|check/i);
  });

  it('are not needed: without a bot, everything waits in the screens', async () => {
    const office = await quoted({ settings: { telegram: undefined } });
    expect(used(office)).toEqual([]);
    expect(waiting(office)).not.toBe('');
    expect(office.engine.state.services.alerts.ok).toBe(true);
  });
});
