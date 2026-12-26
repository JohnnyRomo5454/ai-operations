import type { Cents, Company, Decision, Event, Job, Lang, Message, Ms, QuoteLine, Reading, ServiceId, Slot, Topic } from './types.ts';

/**
 * The outside world. Whoever connects a real one writes these five pieces and nothing else.
 *
 * Every call that leaves something done carries a `key`, that never changes for the same thing. A service that receives
 * the same key again must not do it again: it answers what it answered the first time, with `repeated`.
 */
export type Services = {
  ai: { read(input: ReadInput): Promise<Reading> };
  messages: { send(message: { key: string; to: string; text: string; lang: Lang; job: Job; message: Message }): Promise<Receipt> };
  calendar: {
    /** Days when a crew is free to start, from `from` on. The first ones, or the first ones of that day of the week. */
    free(search: { days: number; from: Ms; weekday?: number }): Promise<Slot[]>;
    book(visit: { key: string; slot: Slot; title: string; address: string }): Promise<Receipt | { taken: true }>;
    /** With its reference, or with the name that `book` got when its answer never arrived: then it may be there or not. */
    cancel(visit: { key: string } & ({ ref: string } | { booking: string })): Promise<void>;
  };
  payments: { invoice(invoice: { key: string; number: number; to: string; lines: QuoteLine[]; off: number; total: Cents }): Promise<Receipt> };
  alerts: { tell(alert: Alert): Promise<Receipt> };
};

export type Receipt = { ref: string; repeated?: boolean };

export type ReadInput = {
  company: Company;
  topics: readonly Topic[];
  /** What is known about the job. The messages are inside, from the first to the last. */
  job: Job;
  /** The ones that nobody has read. */
  fresh: Message[];
  now: Ms;
};

/** What reaches the phone of the owner. */
export type Alert =
  | { key: string; about: 'decision'; decision: Decision; job: Job; again: boolean }
  | { key: string; about: 'service'; service: ServiceId; waiting: number }
  | { key: string; about: 'day'; summary: Summary };

export type Summary = { from: Ms; to: Ms; wrote: number; answered: number; quoted: Cents; booked: number; paid: Cents; waiting: number };

/** `down`: it may answer later, so it is tried again. `refused`: it answered that no, and trying again would change nothing. */
export class ServiceError extends Error {
  readonly kind: 'down' | 'refused';
  constructor(kind: 'down' | 'refused', message: string) {
    super(message);
    this.name = 'ServiceError';
    this.kind = kind;
  }
}

/** Where everything that happens is written. */
export type Store = {
  load(): Promise<Event[]>;
  /** All of them or none. When it returns, they survive a power cut. */
  append(events: Event[]): Promise<void>;
  /** From now on, `load` leaves these jobs out: they ended long ago. A store without this keeps everything in memory. */
  rest?(jobs: readonly Job[]): Promise<void>;
  /** Everything about a job that was resting, and it does not rest any more. Null when there is none. */
  wake?(who: { phone: string } | { invoice: number }): Promise<Event[] | null>;
};
