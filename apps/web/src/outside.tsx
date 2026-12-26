import type { ReactNode } from 'react';
import { BenchPanel } from './bench.tsx';
import { useNarrow } from './bits.tsx';
import { useDemo } from './demo/context.ts';
import { Phone } from './phone.tsx';
import { useDesk } from './desk.ts';
import { NO_CONTACT, WHATSAPP } from './links.ts';
import { go } from './router.ts';
import { useText } from './text.ts';

export type Tab = 'customer' | 'tests';

/** What is not the company: the phone of a customer, and the ways to put the system in trouble. */
export function Outside({ seen, tab, onTab, onDecide, onShow, onJob }: { seen: boolean; tab: Tab; onTab: (tab: Tab) => void; onDecide: () => void; onShow: () => void; onJob: () => void }): ReactNode {
  useDesk();
  const demo = useDemo();
  const { lang, t, L } = useText();
  const job = demo?.jobOf();
  const touched = demo?.touched ?? false;
  const only = useNarrow() && seen;
  const paid = (job?.closed?.as ?? job?.aside) === 'paid';
  const decided = job?.settled.filter(({ settled }) => settled && settled.how !== 'replaced').length ?? 0;
  return (
    <div className="outside" role={only ? 'main' : 'complementary'} aria-label={t('theirSide')}>
      {only && <h1 className="hidden">{tab === 'customer' ? t('theirSide') : t('testIt')}</h1>}
      <div className="tabs" role="group">
        <button type="button" aria-pressed={tab === 'customer'} onClick={() => onTab('customer')}>{t('beCustomer')}</button>
        <button type="button" aria-pressed={tab === 'tests'} onClick={() => onTab('tests')}>{t('testIt')}</button>
      </div>
      {tab === 'customer' ? (
        <>
          <Phone onDecide={onDecide} />
          {paid && (
            <div className="whole">
              <p><b>{L('That was a whole job.', 'Ese fue un trabajo completo.')}</b> {L(`You decided ${decided === 1 ? 'once' : decided === 2 ? 'twice' : `${decided} times`}. The agents did the rest.`, `Decidiste ${decided} ${decided === 1 ? 'vez' : 'veces'}. Los agentes hicieron lo demás.`)}</p>
              {!NO_CONTACT && <a className="btn main" href={WHATSAPP(L('Hi Johnny, I tried the operations center.', 'Hola Johnny, probé el centro de operaciones.'))} target="_blank" rel="noopener noreferrer">{L('I want one for my company', 'Quiero uno para mi empresa')}</a>}
            </div>
          )}
        </>
      ) : <BenchPanel seen={seen} onShow={onShow} />}
      {touched && (
        <p className="under">
          {tab === 'customer' && job && <button type="button" className="see-work" onClick={onJob}>{t('seeWork')}</button>}
          {tab === 'customer' && job && <button type="button" onClick={() => demo?.newCustomer()}>{t('anotherCustomer')}</button>}
          <button type="button" disabled={demo?.off} onClick={() => void demo?.restart().then(() => go(lang, { screen: 'jobs' }))}>{t('startAgain')}</button>
        </p>
      )}
    </div>
  );
}
