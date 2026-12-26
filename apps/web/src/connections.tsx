import type { ReactNode } from 'react';
import type { ServiceId } from '@operations/engine';
import { Button, Since } from './bits.tsx';
import { useDemo } from './demo/context.ts';
import { useDesk } from './desk.ts';
import { ballOf, serviceName } from './tell.ts';
import { useText } from './text.ts';
import { usageOf } from './usage.ts';

const ORDER: ServiceId[] = ['messages', 'ai', 'calendar', 'payments', 'alerts'];

/** The services that the agents need. Any of them can fail, and here it is seen what happens then. */
export function Connections(): ReactNode {
  const desk = useDesk();
  const demo = useDemo();
  const { lang, t, L } = useText();
  const usage = demo?.box.meters ?? usageOf(desk.state);
  const use: Record<ServiceId, string> = {
    messages: L('What customers write, and what is sent to them', 'Lo que escriben los clientes y lo que se les envía'),
    ai: L('Understands each message. It doesn’t decide, and it doesn’t do math', 'Entiende cada mensaje. No decide ni hace sumas'),
    calendar: L('When each crew is free', 'Cuándo está libre cada equipo'),
    payments: L('Creates the invoices, and says when they are paid', 'Hace las facturas y avisa cuando se pagan'),
    alerts: L('Tell you what needs you, wherever you are', 'Te avisan lo que te necesita, estés donde estés'),
  };
  const waiting = (service: ServiceId): number => [...desk.state.jobs.values()].filter((job) => { const ball = ballOf(job, desk.state, desk.now()); return ball.with === 'service' && ball.service === service; }).length;

  return (
    // With everything working there is nothing to press here, and with a keyboard it also has to move.
    <div className="screen connections" {...(demo ? {} : { tabIndex: 0, role: 'region', 'aria-label': t('connections') })}>
      <header className="title"><h1>{t('connections')}</h1></header>
      <p className="lead">{L('The agents need these services, and one day one of them fails. They try three times, then wait, tell the customer the truth, and carry on by themselves when it’s back.', 'Los agentes necesitan estos servicios, y algún día uno falla. Intentan tres veces, luego esperan, le dicen la verdad al cliente y siguen solos cuando vuelve.')}{demo && ` ${L('Cut one off and see.', 'Corta uno y míralo.')}`}</p>
      <table className="list services">
        <thead><tr><th scope="col">{t('usedFor')}</th><th scope="col">{t('state')}</th><th scope="col" className="number">{t('callsToday')}</th><th scope="col" className="number">{t('failed')}</th><th scope="col" className="number">{t('repeated')}</th><th scope="col"><span className="hidden">{t(demo ? 'cutOff' : 'tryNow')}</span></th></tr></thead>
        <tbody>
          {ORDER.map((service) => {
            const known = desk.state.services[service];
            const cut = demo?.box.off.has(service) ?? false;
            const meter = usage[service];
            const n = waiting(service);
            return (
              <tr key={service} className={known.ok && !cut ? undefined : 'down'}>
                <td className="who"><b>{serviceName(service, lang)}</b><span>{use[service]}</span></td>
                <td className="state">
                  {known.ok ? (cut ? <><b className="bad">{L('Cut off', 'Cortado')}</b><span>{L('No agent has needed it yet', 'Ningún agente lo ha necesitado todavía')}</span></> : <b className="good">{t('working2')}</b>)
                    : <><b className="bad">{t('notAnswering')}</b><span>{known.since && <><Since at={known.since} />. </>}{n > 0 ? L(`${n} ${n === 1 ? 'job waits' : 'jobs wait'}`, `${n} ${n === 1 ? 'trabajo espera' : 'trabajos esperan'}`) : null}</span></>}
                </td>
                <td className="number" data-label={t('callsToday')}>{meter.calls}</td>
                <td className="number" data-label={t('failed')}>{meter.failed}</td>
                <td className="number" data-label={t('repeated')}>{meter.repeated}</td>
                <td className="number act">{demo ? (cut ? <Button kind="main" onClick={() => void demo.mend(service)}>{t('bringBack')}</Button> : <Button onClick={() => demo.cut(service)}>{t('cutOff')}</Button>) : !known.ok && <Button onClick={() => void desk.tryAgain(service)}>{t('tryNow')}</Button>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
