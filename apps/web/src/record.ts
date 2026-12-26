import type { Decision, Event, Job, Message, Ms } from '@operations/engine';

/** Something that came from outside, or the time that went by: the reason of what the agents did next. */
export type Cause =
  | { kind: 'message'; at: Ms; key: number; message: Message; repeated?: boolean }
  | { kind: 'owner'; at: Ms; key: number; event: Event; decision?: Decision }
  | { kind: 'paid'; at: Ms; key: number; amount: number; owner: boolean }
  | { kind: 'time'; at: Ms; key: number; why: 'silence' | 'tomorrow' | 'over' | 'back' | 'gave_up' };

/** One step of an agent. The tries of the same thing are together. */
export type Deed = { key: number; at: Ms; event: Event; tries?: Extract<Event, { type: 'failed' }>[]; decision?: Decision };

/** What happened, and beside it what the agents did because of it. */
export type Turn = { key: number; causes: Cause[]; deeds: Deed[] };

/** Reads the events of a job as a story with causes. */
export function turnsOf(job: Job): Turn[] {
  const turns: Turn[] = [];
  const messages = new Map(job.messages.map((message) => [message.id, message]));
  const decisions = new Map([...job.open, ...job.settled].map((decision) => [decision.id, decision]));
  let turn: Turn = { key: 0, causes: [], deeds: [] };
  const open = (cause: Cause, together = false): void => {
    if (!(together && turn.deeds.length === 0 && turn.causes.length > 0)) {
      turn = { key: cause.key, causes: [], deeds: [] };
      turns.push(turn);
    }
    turn.causes.push(cause);
  };
  const did = (event: Event, more: Partial<Deed> = {}): void => { turn.deeds.push({ key: event.seq, at: event.at, event, ...more }); };
  let failing = false;

  for (const event of job.log) {
    const { seq: key, at } = event;
    if (failing && event.type !== 'failed' && event.type !== 'alerted' && event.type !== 'sorry' && !(event.type === 'said' && event.lines.some(({ say }) => say === 'service_down')) && event.type !== 'delivered' && event.type !== 'heard') {
      failing = false;
      if (['read', 'times', 'booked', 'unbooked', 'invoice_ready', 'taken'].includes(event.type)) open({ kind: 'time', at, key, why: 'back' });
    }
    switch (event.type) {
      case 'heard': {
        const message = messages.get(event.id);
        if (message) open({ kind: 'message', at, key, message }, turn.causes.every(({ kind }) => kind === 'message'));
        break;
      }
      case 'heard_again':
      case 'paid_again':
      case 'read':
      case 'quoted':
      case 'times':
      case 'booked':
      case 'taken':
      case 'unbooked':
      case 'invoice_ready':
      case 'refused':
        if (event.type === 'quoted' && event.by === 'owner') break;
        did(event);
        break;
      case 'said': {
        const message = messages.get(event.id);
        if (event.by === 'owner') {
          if (message) open({ kind: 'message', at, key, message }, false);
          break;
        }
        const say = event.lines.map((line) => line.say);
        if (say.includes('nudge')) open({ kind: 'time', at, key, why: 'silence' });
        else if (say.includes('visit_soon')) open({ kind: 'time', at, key, why: 'tomorrow' });
        if (message) turn.causes.push({ kind: 'message', at, key, message });
        did(event);
        break;
      }
      case 'delivered':
        if (event.repeated) did(event);
        break;
      case 'asked_owner': {
        const decision = decisions.get(event.decision.id) ?? event.decision;
        if (decision.kind === 'done') open({ kind: 'time', at, key, why: 'over' });
        did(event, { decision });
        break;
      }
      case 'settled':
        open({ kind: 'owner', at, key, event, decision: decisions.get(event.decision) });
        break;
      case 'hold':
        // It is told with the decision that caused it.
        if (turn.causes.at(-1)?.at !== at || turn.causes.at(-1)?.kind !== 'owner') open({ kind: 'owner', at, key, event });
        break;
      case 'paid':
      case 'odd_payment':
        open({ kind: 'paid', at, key, amount: event.amount, owner: event.by === 'owner' });
        break;
      case 'closed':
        if (event.by === 'owner') open({ kind: 'owner', at, key, event });
        else if (event.as === 'no_answer') { open({ kind: 'time', at, key, why: 'gave_up' }); did(event); }
        else did(event);
        break;
      case 'failed': {
        failing = true;
        const last = turn.deeds.at(-1);
        if (last?.tries && last.event.type === 'failed' && last.event.act === event.act) last.tries.push(event);
        else did(event, { tries: [event] });
        break;
      }
      default:
    }
  }
  return turns;
}

/** From the first message to the payment. */
export const PHASES = ['request', 'quote', 'booking', 'work', 'payment'] as const;
export function phaseOf(job: Job): number {
  if (job.paid !== undefined) return 5;
  if (job.done !== undefined) return 4;
  if (job.visit?.ref) return 3;
  if (job.quote?.accepted !== undefined) return 2;
  return job.quote ? 1 : 0;
}
