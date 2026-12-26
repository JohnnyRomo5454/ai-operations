import { AGENTS, type AgentId, type Engine, type Rules, type ServiceId, type Settlement } from '@operations/engine';

/** Everything that the owner can do from the screen. What arrives is never trusted: it is read field by field. */

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, most = 2_000): string | null => (typeof value === 'string' && value.length <= most ? value : null);
const whole = (value: unknown, from: number, to: number): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= from && value <= to ? value : null);

/** The same limits as in the screen. */
const RULES: Record<keyof Rules, readonly [number, number]> = { waitSeconds: [0, 3_600], quoteLimit: [0, 100_000_000], discountLimit: [0, 50], followUps: [0, 5], followUpHours: [1, 240], remindOwnerHours: [0, 240], quietFrom: [0, 24], quietTo: [0, 24] };
const SERVICES: readonly ServiceId[] = ['ai', 'messages', 'calendar', 'payments', 'alerts'];

export function settlementFrom(raw: unknown): Settlement | null {
  if (!isObject(raw)) return null;
  switch (raw['how']) {
    case 'approve': case 'refuse': case 'seen': case 'take': case 'let': case 'done': case 'not_yet': return { how: raw['how'] };
    case 'answer': {
      const words = text(raw['text']);
      return words?.trim() ? { how: 'answer', text: words, keep: raw['keep'] === true } : null;
    }
    case 'change': {
      const off = raw['off'] === undefined ? undefined : whole(raw['off'], 0, 50);
      if (off === null) return null;
      if (raw['prices'] === undefined) return { how: 'change', ...(off === undefined ? {} : { off }) };
      if (!Array.isArray(raw['prices']) || raw['prices'].length > 60) return null;
      const prices = raw['prices'].map((price: unknown) => (price === null ? null : (whole(price, 0, 100_000_000) ?? -1)));
      return prices.includes(-1) ? null : { how: 'change', prices, ...(off === undefined ? {} : { off }) };
    }
    default: return null;
  }
}

/** Does it, and says if something changed. Null when it is not something that can be done. */
export async function act(engine: Engine, raw: unknown): Promise<boolean | null> {
  if (!isObject(raw)) return null;
  const job = text(raw['job'], 40);
  switch (raw['do']) {
    case 'settle': {
      const [decision, settlement] = [text(raw['decision'], 80), settlementFrom(raw['settlement'])];
      return decision && settlement ? engine.settle(decision, settlement) : null;
    }
    case 'takeOver': return job ? engine.takeOver(job) : null;
    case 'giveBack': return job ? engine.giveBack(job) : null;
    case 'close': return job ? engine.close(job) : null;
    case 'write': { const words = text(raw['text']); return job && words?.trim() ? engine.write(job, words) : null; }
    case 'paid': {
      const invoice = engine.state.jobs.get(job ?? '')?.invoice;
      return invoice ? engine.pay({ external: `owner-${invoice.number}`, number: invoice.number, amount: invoice.total, by: 'owner' }) : null;
    }
    case 'setAgent': return AGENTS.includes(raw['agent'] as AgentId) && typeof raw['on'] === 'boolean' ? engine.setAgent(raw['agent'] as AgentId, raw['on']) : null;
    case 'setRule': {
      const rule = raw['rule'] as keyof Rules;
      const limits = Object.hasOwn(RULES, String(rule)) ? RULES[rule] : null;
      const to = limits && whole(raw['to'], limits[0], limits[1]);
      return to === null ? null : engine.setRule(rule, to);
    }
    case 'forget': { const topic = text(raw['topic'], 80); return topic ? engine.forget(topic) : null; }
    case 'tryAgain': if (!SERVICES.includes(raw['service'] as ServiceId)) return null; engine.tryAgain(raw['service'] as ServiceId).catch(() => undefined); return true;
    default: return null;
  }
}
