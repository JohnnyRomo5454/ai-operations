import type { ServiceId, State } from '@operations/engine';

export type Usage = { calls: number; failed: number; repeated: number };

/** How much each service was used and how often it failed, counted from what is written. */
export function usageOf(state: State): Record<ServiceId, Usage> {
  const none = (): Usage => ({ calls: 0, failed: 0, repeated: 0 });
  const usage: Record<ServiceId, Usage> = { ai: none(), messages: none(), calendar: none(), payments: none(), alerts: none() };
  const good = (service: ServiceId, repeated = false): void => { usage[service].calls += 1; if (repeated) usage[service].repeated += 1; };
  const bad = (service: ServiceId): void => { usage[service].calls += 1; usage[service].failed += 1; };
  for (const job of state.jobs.values()) {
    const touched = new Set(job.messages.filter(({ tap }) => tap).map(({ id }) => id));
    for (const event of job.log) {
      switch (event.type) {
        // A touch on a button needs no AI.
        case 'read': if (event.ids.some((id) => !touched.has(id))) good('ai'); break;
        case 'delivered': good('messages', event.repeated); break;
        case 'booked': good('calendar', event.repeated); break;
        case 'times': case 'taken': case 'unbooked': good('calendar'); break;
        case 'invoice_ready': good('payments', event.repeated); break;
        case 'alerted': good('alerts', event.repeated); break;
        case 'failed': bad(event.service); break;
        case 'refused': good(event.service); break;
        default:
      }
    }
  }
  const lost = new Set<ServiceId>();
  for (const event of state.log) {
    if (event.type === 'alerted') good('alerts', event.repeated);
    if (event.type !== 'service') continue;
    if (event.ok) lost.delete(event.service);
    else {
      // The first one is the last of its three tries, that is already counted. The next ones are when it was tried again.
      if (lost.has(event.service) || event.service === 'alerts') bad(event.service);
      lost.add(event.service);
    }
  }
  return usage;
}
