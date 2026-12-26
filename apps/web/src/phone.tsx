import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { clock, invoiceName, longDate, shortDate } from '@operations/assistant';
import { lineTotal, money, sum, type Card, type Job, type Lang, type Tap } from '@operations/engine';
import type { Bubble } from '@operations/sandbox';
import { Button, Dots, Icon } from './bits.tsx';
import { useDemo } from './demo/context.ts';
import type { Demo } from './demo/demo.ts';
import { useDesk } from './desk.ts';
import { ballOf } from './tell.ts';
import { useText } from './text.ts';

/** People that nobody knows, for who starts as another customer. */
const PEOPLE = ['Dana Whitfield, 48 Alder Street', 'Leo Grant, 12 Birch Avenue', 'Mina Park, 6 Quarry Lane', 'Oscar Vale, 91 Station Road', 'Iris Boyd, 3 Meadow Court'];

type Idea = { text: string; tap?: Tap };

/** What the customer could say now. The first one always takes the story to the next step. */
export function ideasFor(job: Job | undefined, turn: number, lang: Lang): Idea[] {
  const L = (en: string, es: string): string => (lang === 'en' ? en : es);
  const say = (...texts: string[]): Idea[] => texts.map((text) => ({ text }));
  if (!job) return say(L('Hi! I need three bedrooms painted', 'Hola, necesito pintar tres cuartos'), L('How much for a kitchen?', '¿Cuánto cuesta una cocina?'), L('Do you paint house exteriors?', '¿Pintan casas por fuera?'));
  if (job.hold || job.open.some(({ kind }) => kind === 'person')) return [];
  const ended = job.closed?.as ?? job.aside;
  if (ended === 'paid') return say(L('Thank you!', '¡Gracias!'));
  if (ended) return say(...(ended === 'declined' && job.quote ? [L('Actually, yes. Let’s do it', 'Mejor sí, hagámoslo')] : []), L('I changed my mind, I want one bedroom painted', 'Cambié de opinión, quiero pintar un cuarto'));
  const { quote, asked } = job;
  if (!quote) {
    switch (asked) {
      case null: return [];
      case 'work': return say(L('Three bedrooms', 'Tres cuartos'), L('My kitchen cabinets', 'Los gabinetes de mi cocina'));
      case 'rooms': return say(L('3 bedrooms, the living room and 2 bathrooms', '3 cuartos, la sala y 2 baños'));
      case 'ceilings': return say(L('Yes, the ceilings too', 'Sí, los techos también'), L('Just the walls', 'Solo las paredes'));
      case 'contact': return say(PEOPLE[turn % PEOPLE.length] ?? '', L('Are you insured?', '¿Tienen seguro?'));
      case 'name': return say((PEOPLE[turn % PEOPLE.length] ?? '').split(',')[0] ?? '');
      case 'address': return say((PEOPLE[turn % PEOPLE.length] ?? '').split(', ')[1] ?? '');
      case 'many:cabinet': return say(L('There are 18 doors', 'Son 18 puertas'));
      case 'many:deck': return say(L('12 by 20 feet', '12 por 20 pies'));
      case 'many:fence': return say(L('About 90 feet', 'Unos 90 pies'));
      default: return say('3');
    }
  }
  if (quote.sent === undefined) return [];
  if (quote.accepted === undefined) return job.open.length > 0 ? [] : say(L('Can I get 10% off?', '¿Me hacen 10% de descuento?'), L('Let me think about it', 'Déjame pensarlo'));
  if (!job.visit) return job.slots.length > 0 ? say(L('Another day, please', 'Otro día, por favor')) : [];
  if (job.done === undefined) return say(L('What time do they arrive?', '¿A qué hora llegan?'), L('Can we change the date?', '¿Podemos cambiar la fecha?'), ...(job.settled.some(({ kind }) => kind === 'note') || job.open.some(({ kind }) => kind === 'note') ? [] : [L('The gate code is 4471', 'El código del portón es 4471')]));
  return [];
}

export function Phone({ onDecide }: { onDecide?: () => void }): ReactNode {
  const desk = useDesk();
  const demo = useDemo();
  const { lang, t, L } = useText();
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const thread = demo?.thread() ?? [];
  const job = demo?.jobOf();
  const doing = job ? desk.busy.get(job.id) : undefined;
  const waiting = demo?.outbox.filter(({ phone }) => phone === demo.phone) ?? [];
  const typing = doing !== undefined && doing.act !== 'deliver' && !job?.hold;
  const mine = job ? ballOf(job, desk.state, desk.now()).with === 'you' && !typing : false;
  // With the owner thinking, there is one thing to do, and it is not here.
  const ideas = demo && !typing && !mine && waiting.length === 0 && thread.at(-1)?.mine !== true ? ideasFor(job, demo.phones.length - 1, lang) : [];

  useLayoutEffect(() => {
    const element = list.current;
    if (element) element.scrollTo({ top: element.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }, [thread.length, typing, ideas.length, waiting.length, demo?.phone]);

  if (!demo) return null;
  const say = (idea: Idea): void => {
    if (!idea.text.trim()) return;
    void demo.say(idea.text.trim(), { lang: job?.lang ?? lang, tap: idea.tap });
    setText('');
  };
  const send = (event: FormEvent): void => {
    event.preventDefault();
    say({ text });
  };

  return (
    <section className="phone" aria-label={L('The phone of the customer', 'El teléfono del cliente')}>
      <div className="glass">
        <p className="bar" aria-hidden="true"><Clock /><i className="lens" /><span className={`signal ${demo.box.off.has('messages') ? 'none' : ''}`}><i /><i /><i /><i /></span></p>
        <header><b>{desk.state.company.name}</b><span>{t('textMessages')}{job?.name ? L(`. You are ${job.name.split(' ')[0]}`, `. Eres ${job.name.split(' ')[0]}`) : ''}</span></header>
        <div className="thread" ref={list} role="log" aria-live="polite" tabIndex={0} aria-label={t('textMessages')}>
          {thread.length === 0 && waiting.length === 0 && <p className="hint">{t('sayHi')}</p>}
          {thread.map((bubble) => <BubbleRow key={bubble.key} bubble={bubble} job={job} demo={demo} />)}
          {waiting.map(({ key, text: words }) => <div key={key} className="bubble mine waiting"><p>{words}</p><small>{t('notDelivered')}</small></div>)}
          {typing && <div className="bubble typing"><Dots /><span className="hidden">{t('typing')}</span></div>}
        </div>
        {mine && onDecide && <button type="button" className="turn-note" onClick={onDecide}><b>{t('ownerTurn')}</b><span>{t('goDecide')}</span></button>}
        {ideas.length > 0 && <div className="ideas" role="group" aria-label={L('What you could write', 'Lo que podrías escribir')}>{ideas.map((idea) => <button key={idea.text} type="button" onClick={() => say(idea)}>{idea.text}</button>)}</div>}
        <form onSubmit={send}>
          <input value={text} maxLength={500} autoComplete="off" enterKeyHint="send" placeholder={t('writeMessage')} aria-label={t('writeMessage')} onChange={(event) => setText(event.target.value)} />
          <button type="submit" aria-label={t('send')} disabled={!text.trim()}><Icon name="send" /></button>
        </form>
      </div>
    </section>
  );
}

function Clock(): ReactNode {
  const desk = useDesk();
  const [, tick] = useState(0);
  useEffect(() => { const timer = setInterval(() => tick((n) => n + 1), 5_000); return () => clearInterval(timer); }, []);
  return <span>{clock(desk.now(), desk.zone, 'en').replace(/\s.*$/, '')}</span>;
}

function BubbleRow({ bubble, job, demo }: { bubble: Bubble; job?: Job; demo: Demo }): ReactNode {
  return (
    <div className={`bubble ${bubble.mine ? 'mine' : ''} ${bubble.card ? 'with-card' : ''}`}>
      <p>{bubble.text}</p>
      {bubble.card && job && <CardRow card={bubble.card} job={job} demo={demo} />}
    </div>
  );
}

/** What can be touched: accept the quote, choose the day, pay the invoice. */
function CardRow({ card, job, demo }: { card: Card; job: Job; demo: Demo }): ReactNode {
  const { lang, t, L } = useText();
  const zone = demo.zone;
  const tap = (text: string, value: Tap): void => { void demo.say(text, { lang: job.lang, tap: value }); };
  const busy = demo.off || demo.hurry === 'jump';

  if (card.kind === 'quote') {
    const written = job.log.findLast((event) => event.type === 'quoted' && event.version === card.version);
    if (written?.type !== 'quoted') return null;
    const current = job.quote?.version === card.version && !job.closed;
    const accepted = job.quote?.version === card.version && job.quote.accepted !== undefined;
    return (
      <div className="card">
        <ul>
          {written.lines.map((line, index) => <li key={index}><span>{line.name[lang]}{line.qty > 1 ? ` × ${line.qty.toLocaleString('en-US')}` : ''}</span><b>{money(lineTotal(line) ?? 0)}</b></li>)}
          {written.off > 0 && <li><span>{L(`${written.off}% off`, `${written.off}% de descuento`)}</span><b>−{money((sum(written.lines) ?? 0) - (written.total ?? 0))}</b></li>}
        </ul>
        <p className="card-total"><span>{t('total')}</span><b>{money(written.total ?? 0)}</b></p>
        {accepted ? <p className="card-state">{t('accepted')}</p> : current ? <Button kind="main" disabled={busy} onClick={() => tap(L('Yes, let’s go ahead', 'Sí, sigamos'), { k: 'accept', version: card.version })}>{t('accept')}</Button> : <p className="card-state off">{t('oldQuote')}</p>}
      </div>
    );
  }
  if (card.kind === 'times') {
    const open = !job.visit && job.slots.length > 0 && job.slots.every((slot, index) => slot.start === card.slots[index]?.start);
    return (
      <div className="card days">
        {card.slots.map((slot) => <Button key={slot.start} disabled={!open || busy} className={job.visit?.slot.start === slot.start ? 'chosen' : ''} onClick={() => tap(L(`${shortDate(slot.start, zone, 'en')} works for me`, `El ${shortDate(slot.start, zone, 'es')} me queda bien`), { k: 'slot', start: slot.start })}>{shortDate(slot.start, zone, lang)}</Button>)}
      </div>
    );
  }
  if (card.kind === 'visit') {
    const day = longDate(card.slot.start, zone, lang);
    return <div className="card visit"><b>{day.charAt(0).toUpperCase() + day.slice(1)}</b><span>{clock(card.slot.start, zone, lang)}</span></div>;
  }
  const { invoice } = job;
  if (!invoice || invoice.number !== card.number) return null;
  return (
    <div className="card">
      <p className="card-total"><span>{t('invoice')} {invoiceName(card.number)}</span><b>{money(invoice.total)}</b></p>
      {job.paid === undefined ? <Button kind="main" disabled={busy} onClick={() => void demo.pay(invoice.number, invoice.total)}>{t('pay')} {money(invoice.total)}</Button> : <p className="card-state">{t('paid')}</p>}
    </div>
  );
}
