/** Talks with the assistant in a terminal, or with the lines of a file. `node tools/talk.ts es < lines.txt` */
import { createInterface } from 'node:readline';
import { makeReader, voice } from '@operations/assistant';
import { Engine, type Lang } from '@operations/engine';
import { MemoryStore, Sandbox } from '@operations/sandbox';
import { larkmere } from '../companies/larkmere.ts';
import { larkmereWords } from '../companies/larkmere.words.ts';

const lang = (process.argv[2] === 'es' ? 'es' : 'en') as Lang;
let now = Date.parse('2027-01-05T18:00:00Z');
let ids = 0;
let external = 0;
const read = makeReader(larkmereWords);
const box = new Sandbox({ company: larkmere, now: () => now, read });
const engine = await Engine.open({ company: larkmere, store: new MemoryStore(), services: box.services, voice, now: () => now, id: () => `i${++ids}`, report: (problem) => console.log('PROBLEM', problem) });

let shown = 0;
const show = (): void => {
  const thread = box.phones.get('555-0142') ?? [];
  for (const bubble of thread.slice(shown)) console.log(`   ◂ ${bubble.text}`);
  shown = thread.length;
};
for await (const line of createInterface({ input: process.stdin })) {
  const text = line.trim();
  const job = [...engine.state.jobs.values()][0];
  if (!text) continue;
  if (text.startsWith('/')) {
    const open = job?.open[0];
    console.log(`   [owner ${text}] ${open ? `${open.kind} ${open.why ?? ''} ${open.question ?? ''} ${open.percent ?? ''}` : 'nothing open'}`);
    if (text === '/ok' && open) await engine.settle(open.id, { how: open.kind === 'done' ? 'done' : 'approve' });
    if (text.startsWith('/price') && open) await engine.settle(open.id, { how: 'change', prices: (job?.quote?.lines ?? []).map((one) => one.cents ?? Number(text.split(' ')[1]) * 100) });
    if (text.startsWith('/off') && open) await engine.settle(open.id, { how: 'change', off: Number(text.split(' ')[1]) });
    if (text === '/no' && open) await engine.settle(open.id, { how: 'refuse' });
    if (text === '/let' && open) await engine.settle(open.id, { how: 'let' });
    if (text === '/seen' && open) await engine.settle(open.id, { how: 'seen' });
    if (text.startsWith('/say') && open) await engine.settle(open.id, { how: 'answer', text: text.slice(5), keep: true });
    if (text.startsWith('/day')) now += Number(text.split(' ')[1] ?? 1) * 86_400_000;
    await engine.run();
    show();
    continue;
  }
  console.log(`▸ ${text}`);
  await engine.receive({ from: '555-0142', text, external: `e${++external}`, lang });
  now += 1_600;
  await engine.run();
  if (process.env['WHY']) { const last = [...engine.state.jobs.values()][0]?.log.findLast(({ type }) => type === 'read'); console.log('     ', JSON.stringify(last && 'reading' in last ? last.reading : null)); }
  show();
}
