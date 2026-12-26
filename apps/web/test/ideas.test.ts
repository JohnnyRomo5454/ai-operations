import { describe, expect, it } from 'vitest';
import { makeReader, voice } from '@operations/assistant';
import { Engine, HOUR, type Job, type Lang, type Ms, type Settlement } from '@operations/engine';
import { MemoryStore, Sandbox } from '@operations/sandbox';
import { larkmere } from '../../../companies/larkmere.ts';
import { larkmereWords } from '../../../companies/larkmere.words.ts';
import { ideasFor } from '../src/phone.tsx';

const TUESDAY = Date.parse('2027-01-05T18:00:00Z');
const DECIDE: Partial<Record<string, Settlement>> = { quote: { how: 'approve' }, price: { how: 'change', prices: [95_000, 95_000, 95_000] }, discount: { how: 'change', off: 10 }, answer: { how: 'answer', text: 'Yes.', keep: false }, note: { how: 'seen' }, person: { how: 'let' }, done: { how: 'done' } };

/** Somebody who only touches what the phone suggests. Returns everything that it suggested, and how it was read. */
async function touch(lang: Lang, choices: readonly number[]): Promise<{ suggested: string[]; read: string[] }> {
  let now: Ms = TUESDAY;
  let n = 0;
  const reader = makeReader(larkmereWords);
  const box = new Sandbox({ company: larkmere, now: () => now, read: reader });
  const engine = await Engine.open({ company: larkmere, store: new MemoryStore(), services: box.services, voice, now: () => now, id: () => `i${++n}`, report: (problem) => { throw problem; } });
  const job = (): Job | undefined => [...engine.state.jobs.values()][0];
  const suggested: string[] = [];
  for (const choice of choices) {
    const ideas = ideasFor(job(), 0, lang);
    suggested.push(...ideas.map(({ text }) => text));
    const idea = ideas[choice % Math.max(1, ideas.length)];
    if (idea) await engine.receive({ from: '555-0142', text: idea.text, external: `e${++n}`, lang, tap: idea.tap });
    now += 2_000;
    await engine.run();
    // The owner answers everything, and the buttons of the cards are touched when there is nothing better to say.
    for (let k = 0; k < 4; k += 1) {
      const open = job()?.open[0];
      const settlement = open && DECIDE[open.kind];
      if (!open || !settlement) break;
      await engine.settle(open.id, settlement);
      await engine.run();
    }
    const current = job();
    if (current?.quote?.sent !== undefined && current.quote.accepted === undefined && choice < 3) await engine.receive({ from: '555-0142', text: 'Yes', external: `e${++n}`, lang, tap: { k: 'accept', version: current.quote.version } });
    else if (current && !current.visit && current.slots[0]) await engine.receive({ from: '555-0142', text: 'That one', external: `e${++n}`, lang, tap: { k: 'slot', start: current.slots[0].start } });
    now += 2_000;
    await engine.run();
    if (choice === 5) now += 80 * HOUR;
    await engine.run();
    const invoice = job()?.invoice;
    if (invoice?.sent !== undefined && job()?.paid === undefined) await engine.pay({ external: `p${++n}`, number: invoice.number, amount: invoice.total });
    await engine.run();
  }
  const read = (job()?.log ?? []).flatMap((event) => (event.type === 'read' ? event.reading.asks.map(({ k }) => k) : []));
  return { suggested, read };
}

describe('what the phone suggests', () => {
  it.each(['en', 'es'] as const)('is always understood, whatever they touch, in %s', async (lang) => {
    const seen = new Set<string>();
    for (let first = 0; first < 3; first += 1) for (let second = 0; second < 3; second += 1) for (let third = 0; third < 3; third += 1) for (const rest of [[0, 0, 0, 0], [1, 1, 5, 5], [2, 5, 0, 5], [5, 0, 1, 1], [1, 1, 1, 0], [4, 3, 4, 0], [4, 4, 0, 5], [3, 1, 2, 5]]) {
      const { suggested, read } = await touch(lang, [first, second, third, ...rest]);
      expect(read, JSON.stringify([first, second, third, ...rest])).not.toContain('unclear');
      expect(read).not.toContain('unknown');
      for (const text of suggested) seen.add(text);
    }
    // Every moment of a job was lived: the first message, the quote, the date and the change of mind.
    const some = lang === 'en' ? ['How much for a kitchen?', 'Are you insured?', 'Can I get 10% off?', 'Let me think about it', 'Another day, please', 'Can we change the date?', 'The gate code is 4471', 'Thank you!'] : ['¿Cuánto cuesta una cocina?', '¿Tienen seguro?', '¿Me hacen 10% de descuento?', 'Déjame pensarlo', 'Otro día, por favor', '¿Podemos cambiar la fecha?', 'El código del portón es 4471', '¡Gracias!'];
    expect(some.filter((text) => !seen.has(text))).toEqual([]);
  });
});
