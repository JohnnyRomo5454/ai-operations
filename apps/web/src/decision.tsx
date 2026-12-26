import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { choicesOf, lineTotal, money, readMoney, sum, type Decision, type Job, type QuoteLine, type Settlement } from '@operations/engine';
import { Button } from './bits.tsx';
import { useDesk } from './desk.ts';
import { decisionText, wordsOf } from './tell.ts';
import { useText } from './text.ts';

/** The lines of a quote. With `prices`, the owner can write in them. */
export function QuoteTable({ lines, off, total, prices, onPrice, wrong }: { lines: readonly QuoteLine[]; off: number; total: number | null; prices?: (string | null)[]; onPrice?: (index: number, text: string) => void; wrong?: ReadonlySet<number> }): ReactNode {
  const { lang, t, L } = useText();
  const id = useId();
  return (
    <table className="lines">
      <tbody>
        {lines.map((line, index) => {
          const open = prices && prices[index] !== null && prices[index] !== undefined;
          const amount = lineTotal(line);
          return (
            <tr key={`${line.item ?? line.name.en}-${index}`}>
              <th scope="row" id={`${id}-${index}`}>{line.name[lang]}</th>
              <td className="each">
                {open ? (
                  <span className="priced">
                    {line.qty > 1 && <>{line.qty} × </>}
                    <span className="money-box"><i>$</i><input inputMode="decimal" autoComplete="off" value={prices[index] ?? ''} aria-label={`${t('unitPrice')}: ${line.name[lang]}`} aria-invalid={wrong?.has(index) || undefined} onChange={(event) => onPrice?.(index, event.target.value)} /></span>
                  </span>
                ) : line.cents === null ? null : <>{line.qty.toLocaleString('en-US')}{line.unit === 'each' ? '' : line.unit === 'sqft' ? L(' sq ft', ' pies²') : L(' ft', ' pies')} × {money(line.cents)}</>}
              </td>
              <td className="sum">{amount === null ? (open ? '' : <b className="none">{t('noPriceYet')}</b>) : money(amount)}</td>
            </tr>
          );
        })}
        {off > 0 && <tr><th scope="row">{L(`${off}% off`, `${off}% de descuento`)}</th><td /><td className="sum">{total === null ? '' : `−${money((sum(lines) ?? 0) - total)}`}</td></tr>}
      </tbody>
      <tfoot><tr><th scope="row">{t('total')} <small>{t('beforeTax')}</small></th><td /><td className="sum">{total === null ? '—' : money(total)}</td></tr></tfoot>
    </table>
  );
}

/** Something that only the owner can decide, with everything that is needed to do it. */
export function DecisionCard({ decision, job }: { decision: Decision; job: Job }): ReactNode {
  const desk = useDesk();
  const { lang, t } = useText();
  const [editing, setEditing] = useState(false);
  const { title, why } = decisionText(decision, job, desk.state, lang);
  const answer = (settlement: Settlement): void => {
    // The button that was pressed goes away with the card: without this, who uses the keyboard would be left nowhere.
    void desk.settle(decision.id, settlement).then(() => document.getElementById('main')?.focus({ preventScroll: true }));
  };

  return (
    <section className="decision" aria-label={title}>
      <header><h2>{title}</h2><p>{why}</p></header>
      {decision.kind === 'quote' && (editing ? <Edit job={job} onSend={answer} onBack={() => setEditing(false)} /> : (
        <>
          {job.quote && <QuoteTable lines={job.quote.lines} off={job.quote.off} total={job.quote.total} />}
          <div className="actions">
            <Button kind="main" onClick={() => answer({ how: 'approve' })}>{t('approve')}</Button>
            <Button onClick={() => setEditing(true)}>{t('change')}</Button>
            <Button onClick={() => answer({ how: 'refuse' })}>{t('reject')}</Button>
          </div>
        </>
      ))}
      {decision.kind === 'price' && <Edit job={job} missing onSend={answer} onBack={() => answer({ how: 'refuse' })} />}
      {decision.kind === 'discount' && <Discount decision={decision} job={job} onSend={answer} />}
      {decision.kind === 'answer' && <Answer decision={decision} job={job} onSend={answer} />}
      {decision.kind === 'note' && (
        <>
          <LastWords job={job} question={decision.question} />
          <div className="actions">
            <Button kind="main" onClick={() => answer({ how: 'seen' })}>{t('gotIt')}</Button>
            <Button onClick={() => answer({ how: 'take' })}>{t('iWrite')}</Button>
          </div>
        </>
      )}
      {decision.kind === 'person' && (
        <>
          <LastWords job={job} />
          <div className="actions">
            <Button kind="main" onClick={() => answer({ how: 'take' })}>{t('takeOver')}</Button>
            {choicesOf(decision).includes('let') && <Button onClick={() => answer({ how: 'let' })}>{t('letAgent')}</Button>}
          </div>
        </>
      )}
      {decision.kind === 'done' && (
        <div className="actions">
          <Button kind="main" onClick={() => answer({ how: 'done' })}>{t('yesDone')}</Button>
          <Button onClick={() => answer({ how: 'not_yet' })}>{t('notYet')}</Button>
        </div>
      )}
    </section>
  );
}

const asText = (cents: number | null): string => (cents === null ? '' : money(cents).replace('$', '').replace(/\.00$/, ''));

/** Other prices, or a percent off. The new total is seen before it goes out. */
function Edit({ job, missing = false, onSend, onBack }: { job: Job; missing?: boolean; onSend: (settlement: Settlement) => void; onBack: () => void }): ReactNode {
  const { t, L } = useText();
  const { quote } = job;
  const lines = quote?.lines ?? [];
  const [prices, setPrices] = useState<(string | null)[]>(() => lines.map(({ cents }) => (missing && cents !== null ? null : asText(cents))));
  const [off, setOff] = useState(String(quote?.off ?? 0));
  const [tried, setTried] = useState(false);
  const errors = useId();
  const cents = prices.map((text, index) => (text === null ? (lines[index]?.cents ?? null) : readMoney(text)));
  const percent = /^\d{1,2}$/.test(off.trim()) && Number(off) <= 50 ? Number(off) : null;
  const wrong = new Set(cents.flatMap((value, index) => (value === null || value === 0 ? [index] : [])));
  const next = lines.map((line, index) => ({ ...line, cents: cents[index] ?? null }));
  const total = wrong.size > 0 || percent === null ? null : sum(next, percent);
  const send = (event: FormEvent): void => {
    event.preventDefault();
    if (total === null) setTried(true);
    else onSend({ how: 'change', prices: cents, off: percent ?? 0 });
  };
  return (
    <form onSubmit={send} noValidate>
      <QuoteTable lines={next} off={percent ?? 0} total={total} prices={prices} wrong={tried ? wrong : undefined} onPrice={(index, text) => setPrices(prices.map((old, i) => (i === index ? text : old)))} />
      {!missing && <label className="inline-field">{t('percentOff')}<span className="money-box percent"><input inputMode="numeric" autoComplete="off" value={off} aria-invalid={(tried && percent === null) || undefined} onChange={(event) => setOff(event.target.value)} /><i>%</i></span></label>}
      <p className="error" id={errors} role="alert">{tried && total === null ? (percent === null ? t('percentWrong') : t('amountWrong')) : ''}</p>
      <div className="actions">
        <Button kind="main" type="submit">{total === null ? (missing ? t('sendPrice') : t('sendThis')) : L(`Send for ${money(total)}`, `Enviar por ${money(total)}`)}</Button>
        <Button onClick={onBack}>{missing ? t('iWrite') : t('goBack')}</Button>
      </div>
    </form>
  );
}

function Discount({ decision, job, onSend }: { decision: Decision; job: Job; onSend: (settlement: Settlement) => void }): ReactNode {
  const { t, L } = useText();
  const [off, setOff] = useState(String(Math.min(50, decision.percent || 5)));
  const [tried, setTried] = useState(false);
  const { quote } = job;
  const percent = /^\d{1,2}$/.test(off.trim()) && Number(off) >= 1 && Number(off) <= 50 ? Number(off) : null;
  const total = quote && percent !== null ? sum(quote.lines, percent) : null;
  const send = (event: FormEvent): void => {
    event.preventDefault();
    if (percent === null) setTried(true);
    else onSend({ how: 'change', off: percent });
  };
  return (
    <form onSubmit={send} noValidate>
      <dl className="pair">
        <div><dt>{t('quote')}</dt><dd>{money(quote?.total ?? 0)}</dd></div>
        <div><dt><label htmlFor={`off-${decision.id}`}>{t('percentOff')}</label></dt><dd><span className="money-box percent"><input id={`off-${decision.id}`} inputMode="numeric" autoComplete="off" value={off} aria-invalid={(tried && percent === null) || undefined} onChange={(event) => setOff(event.target.value)} /><i>%</i></span></dd></div>
        <div><dt>{L('New total', 'Nuevo total')}</dt><dd>{total === null ? '—' : money(total)}</dd></div>
      </dl>
      <p className="error" role="alert">{tried && percent === null ? L('Between 1 and 50', 'Entre 1 y 50') : ''}</p>
      <div className="actions">
        <Button kind="main" type="submit">{t('giveDiscount')}</Button>
        <Button onClick={() => onSend({ how: 'refuse' })}>{t('keepPrice')}</Button>
      </div>
    </form>
  );
}

function Answer({ decision, job, onSend }: { decision: Decision; job: Job; onSend: (settlement: Settlement) => void }): ReactNode {
  const { t } = useText();
  const [text, setText] = useState('');
  const [keep, setKeep] = useState(true);
  const [tried, setTried] = useState(false);
  const send = (event: FormEvent): void => {
    event.preventDefault();
    if (text.trim()) onSend({ how: 'answer', text, keep });
    else setTried(true);
  };
  return (
    <form onSubmit={send} noValidate>
      <LastWords job={job} question={decision.question} />
      <label className="field">{t('yourAnswer')}<textarea rows={2} maxLength={600} value={text} aria-invalid={(tried && !text.trim()) || undefined} onChange={(event) => setText(event.target.value)} /></label>
      <p className="error" role="alert">{tried && !text.trim() ? t('answerEmpty') : ''}</p>
      <label className="check"><input type="checkbox" checked={keep} onChange={(event) => setKeep(event.target.checked)} />{t('useAgain')}</label>
      <div className="actions">
        <Button kind="main" type="submit">{t('sendAnswer')}</Button>
        <Button onClick={() => onSend({ how: 'take' })}>{t('iWrite')}</Button>
      </div>
    </form>
  );
}

/** What the customer wrote, in their own words. */
function LastWords({ job, question }: { job: Job; question?: string }): ReactNode {
  const { lang } = useText();
  const said = job.messages.filter(({ from }) => from === 'customer');
  const message = (question ? said.findLast(({ text }) => text.includes(question)) : undefined) ?? said.at(-1);
  return message ? <blockquote>{wordsOf(message, lang, !message.alt)}</blockquote> : null;
}
