import type { ReactNode } from 'react';
import { Bench } from './bench.tsx';
import { useDemo } from './demo/context.ts';
import { Phone } from './phone.tsx';
import { useDesk } from './desk.ts';
import { NO_CONTACT, WHATSAPP } from './links.ts';
import { useText } from './text.ts';

export type Tab = 'customer' | 'tests';

/** What is not the company: the phone of a customer, and the ways to put the system in trouble. */
export function Outside({ tab, onTab, onDecide, onShow }: { tab: Tab; onTab: (tab: Tab) => void; onDecide: () => void; onShow: () => void }): ReactNode {
  useDesk();
  const demo = useDemo();
  const { t, L } = useText();
  const job = demo?.jobOf();
  const paid = job?.closed?.as === 'paid';
  const decided = job?.settled.filter(({ settled }) => settled && settled.how !== 'replaced').length ?? 0;
  return (
    <aside className="outside" aria-label={t('theirSide')}>
      <div className="tabs" role="group">
        <button type="button" aria-pressed={tab === 'customer'} onClick={() => onTab('customer')}>{t('beCustomer')}</button>
        <button type="button" aria-pressed={tab === 'tests'} onClick={() => onTab('tests')}>{t('testIt')}</button>
      </div>
      {tab === 'customer' ? (
        <>
          <Phone onDecide={onDecide} />
          {paid && (
            <div className="whole">
              <p><b>{L('That was a whole job.', 'Ese fue un trabajo completo.')}</b> {L(`The owner decided ${decided} ${decided === 1 ? 'time' : 'times'}. The agents did the rest.`, `El dueño decidió ${decided} ${decided === 1 ? 'vez' : 'veces'}. Los agentes hicieron lo demás.`)}</p>
              {!NO_CONTACT && <a className="btn main" href={WHATSAPP(L('Hi Johnny, I tried the operations center.', 'Hola Johnny, probé el centro de operaciones.'))} target="_blank" rel="noopener noreferrer">{L('I want one for my company', 'Quiero uno para mi empresa')}</a>}
            </div>
          )}
          {job && <button type="button" className="another" onClick={() => demo?.newCustomer()}>{t('anotherCustomer')}</button>}
        </>
      ) : <Bench onShow={onShow} />}
    </aside>
  );
}
