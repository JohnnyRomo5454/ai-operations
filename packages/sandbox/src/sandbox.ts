import { freeCrew, freeSlots, ServiceError, type Alert, type Card, type Company, type Event, type Lang, type Ms, type ReadInput, type Reading, type ServiceId, type Services, type Slot, type Store } from '@operations/engine';

export type Bubble = { key: string; at: Ms; mine: boolean; text: string; alt?: Partial<Record<Lang, string>>; card?: Card };
export type Meter = { calls: number; failed: number; repeated: number; last?: Ms };
type Booking = { ref: string; slot: Slot; crew: number };

export type Saved = {
  phones: [string, Bubble[]][];
  bookings: [string, Booking][];
  invoices: [string, { ref: string; number: number; total: number }][];
  alerts: Alert[];
  meters: Record<ServiceId, Meter>;
  off: ServiceId[];
  ref: number;
};

export type SandboxOptions = {
  company: Company;
  now: () => Ms;
  read: (input: ReadInput) => Reading | Promise<Reading>;
  /** How long each service takes. */
  sleep?: (service: ServiceId) => Promise<void>;
};

const NONE = (): Record<ServiceId, Meter> => ({ ai: meter(), messages: meter(), calendar: meter(), payments: meter(), alerts: meter() });
const meter = (): Meter => ({ calls: 0, failed: 0, repeated: 0 });

/**
 * The world outside, invented: the phones of the customers, a calendar with crews, invoices and the alerts of the owner.
 * It behaves as the real ones do. It takes its time, it can stop answering, and when it hears the same key again it does not do
 * the thing again.
 */
export class Sandbox {
  phones = new Map<string, Bubble[]>();
  bookings = new Map<string, Booking>();
  invoices = new Map<string, { ref: string; number: number; total: number }>();
  alerts: Alert[] = [];
  meters = NONE();
  /** Services that do not answer. */
  off = new Set<ServiceId>();
  /** Runs when something is already done outside and the answer has not arrived yet. */
  afterDoing?: (service: ServiceId, key: string) => void | Promise<void>;
  #ref = 1;
  readonly #options: SandboxOptions;

  constructor(options: SandboxOptions, saved?: Saved) {
    this.#options = options;
    if (!saved) return;
    this.phones = new Map(saved.phones);
    this.bookings = new Map(saved.bookings);
    this.invoices = new Map(saved.invoices);
    this.alerts = saved.alerts;
    this.meters = saved.meters;
    this.off = new Set(saved.off);
    this.#ref = saved.ref;
  }

  save(): Saved {
    return { phones: [...this.phones], bookings: [...this.bookings], invoices: [...this.invoices], alerts: this.alerts, meters: this.meters, off: [...this.off], ref: this.#ref };
  }

  /** What the customer writes appears first in their own phone. */
  write(phone: string, bubble: Omit<Bubble, 'mine'>): void {
    this.phones.set(phone, [...(this.phones.get(phone) ?? []), { ...bubble, mine: true }]);
  }

  readonly services: Services = {
    ai: { read: (input) => this.#ask('ai', () => this.#options.read(input)) },
    messages: {
      send: ({ key, to, message }) => this.#once('messages', key, () => {
        const thread = this.phones.get(to) ?? [];
        if (thread.some((bubble) => bubble.key === key)) return { ref: key, repeated: true };
        this.phones.set(to, [...thread, { key, at: this.#options.now(), mine: false, text: message.text, alt: message.alt, card: message.card }]);
        return { ref: key };
      }),
    },
    calendar: {
      free: (search) => this.#ask('calendar', () => freeSlots(this.#options.company, [...this.bookings.values()], search)),
      book: ({ key, slot }) => this.#once('calendar', key, () => {
        const known = this.bookings.get(key);
        if (known) return { ref: known.ref, repeated: true };
        const crew = freeCrew(slot, [...this.bookings.values()], this.#options.company.crews);
        if (crew === null) return { taken: true };
        const ref = `CAL-${this.#ref++}`;
        this.bookings.set(key, { ref, slot, crew });
        return { ref };
      }),
      cancel: ({ key: name, ...which }) => this.#once('calendar', name, () => {
        for (const [key, { ref }] of this.bookings) if ('ref' in which ? ref === which.ref : key === which.booking) this.bookings.delete(key);
      }),
    },
    payments: {
      invoice: ({ key, number, total }) => this.#once('payments', key, () => {
        const known = this.invoices.get(key);
        if (known) return { ref: known.ref, repeated: true };
        const ref = `PAY-${this.#ref++}`;
        this.invoices.set(key, { ref, number, total });
        return { ref };
      }),
    },
    alerts: {
      tell: (alert) => this.#once('alerts', alert.key, () => {
        if (this.alerts.some(({ key }) => key === alert.key)) return { ref: alert.key, repeated: true };
        this.alerts = [...this.alerts, alert];
        return { ref: alert.key };
      }),
    },
  };

  async #ask<T>(service: ServiceId, answer: () => T | Promise<T>): Promise<T> {
    await this.#options.sleep?.(service);
    const meter = this.meters[service];
    meter.calls += 1;
    if (this.off.has(service)) {
      meter.failed += 1;
      throw new ServiceError('down', `${service} does not answer`);
    }
    const result = await answer();
    meter.last = this.#options.now();
    return result;
  }

  async #once<T>(service: ServiceId, key: string, work: () => T): Promise<T> {
    const result = await this.#ask(service, work);
    if (result && typeof result === 'object' && 'repeated' in result && result.repeated) this.meters[service].repeated += 1;
    await this.afterDoing?.(service, key);
    return result;
  }
}

/** Keeps the events in memory. It copies them, as a database would: nobody can change what is already written. */
export class MemoryStore implements Store {
  events: Event[];
  constructor(events: Event[] = []) {
    this.events = events;
  }
  load(): Promise<Event[]> {
    return Promise.resolve(structuredClone(this.events));
  }
  append(events: Event[]): Promise<void> {
    this.events.push(...structuredClone(events));
    return Promise.resolve();
  }
}
