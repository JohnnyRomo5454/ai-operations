/** The words of the whole project. Everything here can be written to a database as it is. */

export type Lang = 'en' | 'es';
export type Both = Record<Lang, string>;
/** Money is always a whole number of cents. */
export type Cents = number;
/** A moment, in milliseconds. */
export type Ms = number;

/** The four agents. Each one has its own permissions, in `rules.ts`. */
export type AgentId = 'desk' | 'sales' | 'scheduling' | 'billing';
export type ServiceId = 'ai' | 'messages' | 'calendar' | 'payments' | 'alerts';
export type Who = AgentId | 'owner' | 'customer' | 'system';

/* ---------- what a company writes once ---------- */

/** One line of the price list. */
export type Item = {
  id: string;
  /** One and many: "bedroom", "bedrooms". */
  name: Record<Lang, readonly [string, string]>;
  /** How it is written in the quote: "Bedroom, walls". */
  line: Both;
  unit: 'each' | 'sqft' | 'ft';
  cents: Cents;
  /** Hours of the crew for one unit: they decide how many days a job takes. */
  hours: number;
  /** Questions with a yes or a no that change its price: `ceilings`. */
  asks?: readonly string[];
  /** Extras that it can have and that nobody asks about: `trim`. */
  takes?: readonly string[];
  /** This item is one of those extras, once for each item that can have it. */
  extra?: string;
  /** What to ask when they say what and not how many: "How many cabinet doors are there?" */
  howMany?: Both;
};

/** A question of this company, and how its answer is told. */
export type Question = { name: Both; ask: Both; /** Goes after what they want: "with ceilings". */ yes?: Both };

/** Something that the company lets the assistant answer. */
export type Topic = { id: string; name: Both; answer: Both; /** Learned from an answer of the owner. */ learned?: boolean; words?: string[] };

/** What the owner can change at any time. Every one of these is applied by the code, and never by the AI. */
export type Rules = {
  /** Seconds to wait before answering, in case they are still writing. */
  waitSeconds: number;
  /** Above this amount, a quote waits for a person. */
  quoteLimit: Cents;
  /** Up to this percent, Sales can give a discount without asking. */
  discountLimit: number;
  /** How many times an agent writes again when nobody answers. */
  followUps: number;
  followUpHours: number;
  /** A decision that waits longer than this is told to the owner again. */
  remindOwnerHours: number;
  /** Hours when no agent starts a conversation. Answers go out at any hour. */
  quietFrom: number;
  quietTo: number;
};

export type Company = {
  name: string;
  owner: string;
  timeZone: string;
  items: readonly Item[];
  /** `work` is asked to who has not said what they want, and `rooms` to who says "the whole house". The others are the `asks` of the price list. */
  questions: Record<string, Question>;
  topics: readonly Topic[];
  /** What this company does not do, in a sentence that can be said to a customer. */
  notOurs: Both;
  /** Days of the week when the crews work, 0 is Sunday. */
  days: readonly number[];
  open: number;
  close: number;
  crews: number;
  quoteDays: number;
  rules: Rules;
};

/* ---------- a job ---------- */

export type Want = {
  /** What is in the price list. `qty` is null while nobody has said how many. */
  items: { id: string; qty: number | null }[];
  /** Questions with a yes or a no: `{ ceilings: true }`. */
  flags: Record<string, boolean>;
  /** Work that is not in the price list, told in both languages: the customer and the owner may not speak the same one. */
  other: Both[];
  /** "The whole house": it says a lot, and nothing that has a price. */
  vague: boolean;
};

/** Why a person has to look at a conversation. */
export type PersonWhy = 'asked' | 'complaint' | 'damage' | 'refund' | 'legal' | 'unclear' | 'says_paid' | 'late_change' | 'unpaid' | 'amount' | 'twice' | 'refused' | 'more_work' | 'new_address' | 'opted_out' | 'no_times';

/** One thing that the customer asks for in a message. */
export type Ask =
  | { k: 'topic'; id: string }
  | { k: 'unknown'; text: string }
  /** Something that the crew has to know, and that no agent can use: where the key is, the code of the door. */
  | { k: 'note'; text: string }
  /** A percent off, or the amount that they want to pay. */
  | { k: 'discount'; percent?: number; amount?: Cents }
  | { k: 'person'; why: PersonWhy }
  | { k: 'accept'; version?: number }
  | { k: 'decline' }
  | { k: 'slot'; start: Ms }
  /** Another moment than the ones they were given. */
  | { k: 'when'; from?: Ms; weekday?: number; /** They named that day, and not only from when. */ exact?: boolean }
  | { k: 'move' }
  | { k: 'cancel' }
  | { k: 'stop' }
  | { k: 'later' }
  | { k: 'paid' }
  /** "Can you break it down?": the lines of the quote, again. */
  | { k: 'lines' }
  /** "Any news?" */
  | { k: 'news' }
  /** "What time do they come?", when there is a visit. */
  | { k: 'visit' }
  | { k: 'hello' }
  | { k: 'thanks' }
  /** "Great, see you then": it needs no answer, but silence would be rude. */
  | { k: 'fine' }
  | { k: 'robot' }
  | { k: 'trick' }
  | { k: 'not_ours' }
  /** They told something and asked nothing: their name, one more room. The engine adds it, so that nobody is left without an answer. */
  | { k: 'told' }
  | { k: 'unclear' };

/** What the AI understood. It only describes: what happens next is decided by the code. */
export type Reading = {
  lang?: Lang;
  name?: string;
  address?: string;
  want?: Want;
  asks: Ask[];
};

export type Slot = { start: Ms; end: Ms };

/** A touch on a card of the conversation. It needs no AI to be understood. */
export type Tap = { k: 'accept'; version: number } | { k: 'slot'; start: Ms };

export type Card = { kind: 'quote'; version: number } | { kind: 'times'; slots: Slot[] } | { kind: 'visit'; slot: Slot } | { kind: 'invoice'; number: number };

/** What a message says, before it has words. The words are put by the voice, in the language of the customer. */
export type Line =
  | { say: 'hello' }
  | { say: 'ask'; what: string; want: Want; again?: boolean }
  | { say: 'topic'; id: string }
  | { say: 'checking' }
  | { say: 'still_checking' }
  | { say: 'quote'; version: number; total: Cents; want: Want; until: Ms; changed?: boolean }
  | { say: 'quote_again'; version: number }
  | { say: 'times'; days: number; slots: Slot[]; full?: boolean; first?: boolean; /** The day that they named is free, and it is the only one. */ yes?: boolean }
  | { say: 'booked'; slot: Slot }
  /** The date that they already have, when they ask for it. */
  | { say: 'visit'; slot: Slot }
  | { say: 'taken'; slots: Slot[] }
  | { say: 'moving' }
  | { say: 'which_day' }
  | { say: 'expired' }
  | { say: 'visit_soon'; slot: Slot }
  | { say: 'invoice'; number: number; total: Cents }
  | { say: 'paid'; total: Cents }
  /** How to pay, when they have an invoice. */
  | { say: 'pay'; number: number; total: Cents }
  | { say: 'nudge'; about: 'question' | 'quote' | 'times' | 'invoice'; n: number; last: boolean; number?: number }
  | { say: 'person'; why: PersonWhy }
  | { say: 'finding_out' }
  | { say: 'passing_on' }
  | { say: 'still_asking' }
  | { say: 'lines' }
  | { say: 'fine' }
  | { say: 'asking_discount' }
  | { say: 'no_discount' }
  | { say: 'discount_later' }
  | { say: 'robot' }
  | { say: 'trick' }
  | { say: 'not_ours' }
  | { say: 'welcome' }
  /** Something that they told is written down, and it changes nothing. */
  | { say: 'noted' }
  | { say: 'how_can_i_help' }
  | { say: 'later'; until?: Ms; /** What they leave for later is an invoice. */ pay?: boolean }
  | { say: 'declined' }
  | { say: 'cancelled' }
  | { say: 'stopped' }
  | { say: 'unclear' }
  /** After not understanding them with a quote in front: what they can do with it. */
  | { say: 'go_ahead' }
  | { say: 'service_down'; service: ServiceId };

export type Message = {
  id: string;
  at: Ms;
  from: AgentId | 'owner' | 'customer';
  text: string;
  /** Only in the sample data: the same words in the other language. */
  alt?: Partial<Both>;
  card?: Card;
  tap?: Tap;
  /** A message of ours waits here until the service says that it has it. */
  sent?: Ms;
  /** It never got there: a person took the conversation before it went out, the service said no, or it was lost on the way. */
  dropped?: 'taken' | 'refused' | 'undelivered';
};

/** `cents` is null when the price list does not have it: then only a person can put the price. */
export type QuoteLine = { item: string | null; name: Both; qty: number; unit: Item['unit']; cents: Cents | null };

export type Quote = {
  version: number;
  at: Ms;
  lines: QuoteLine[];
  /** Percent taken off the sum. */
  off: number;
  /** Null while a line has no price. */
  total: Cents | null;
  /** A person approved exactly this version. */
  approved: boolean;
  sent?: Ms;
  accepted?: Ms;
  until?: Ms;
};

export type DecisionKind = 'quote' | 'price' | 'discount' | 'answer' | 'note' | 'person' | 'done';
export type Decision = {
  id: string;
  kind: DecisionKind;
  at: Ms;
  by: AgentId;
  /** The version of the quote that it is about. */
  version?: number;
  why?: PersonWhy;
  question?: string;
  percent?: number;
  amount?: Cents;
  /** When the alert arrived, the first time and the last. */
  told?: Ms;
  last?: Ms;
  times: number;
  settled?: { at: Ms; how: Settlement['how'] | 'replaced' };
};

/** What the owner answers to a decision. */
export type Settlement =
  | { how: 'approve' }
  /** Another price for one or more lines, or a percent off. */
  | { how: 'change'; prices?: (Cents | null)[]; off?: number }
  | { how: 'refuse' }
  | { how: 'answer'; text: string; keep: boolean }
  | { how: 'seen' }
  | { how: 'take' }
  | { how: 'let' }
  | { how: 'done' }
  | { how: 'not_yet' };

export type Visit = { slot: Slot; at: Ms; ref?: string; reminded?: Ms };
export type Invoice = { number: number; total: Cents; at: Ms; ref?: string; sent?: Ms };
export type Closed = 'paid' | 'no_answer' | 'declined' | 'cancelled' | 'stopped' | 'by_owner';

/** A step that a service did not answer. */
export type Trouble = { act: string; service: ServiceId; attempts: number; since: Ms; next: Ms | null };

export type Job = {
  id: string;
  n: number;
  at: Ms;
  changed: Ms;
  lang: Lang;
  phone: string;
  name?: string;
  address?: string;
  want: Want;
  messages: Message[];
  /** Messages of the customer that no agent has read. */
  unread: string[];
  /** When the customer wrote the last time. */
  heard: Ms;
  /** The assistant has said that it is an AI. */
  met: boolean;
  asks: Ask[];
  /** The question that waits for an answer. */
  asked: string | null;
  misses: number;
  quote?: Quote;
  open: Decision[];
  settled: Decision[];
  /** The times that the customer has in front. */
  slots: Slot[];
  /** They do not want those: look from here on. */
  after?: { from?: Ms; weekday?: number; exact?: boolean };
  visit?: Visit;
  /** The visit has to leave the calendar, to find another day or to end. */
  leaving?: 'move' | 'cancel';
  done?: Ms;
  /** The work did not end when it should: ask again then. */
  askDoneAt?: Ms;
  invoice?: Invoice;
  paid?: Ms;
  /** It had ended so, and it is open only while somebody answers what they wrote. */
  aside?: Closed;
  /** They already got the thanks for the payment. It is said once, although they come back later. */
  thanked?: boolean;
  /** A person writes in this conversation, and the agents wait. */
  hold: boolean;
  nudges: number;
  /** Since when it is the turn of the customer. */
  turn?: Ms;
  trouble?: Trouble;
  /** They know that this service is not answering: it is said once. */
  sorry?: ServiceId;
  closed?: { as: Closed; at: Ms };
  log: Event[];
};

/* ---------- what happened ---------- */

/** Everything that changes the state is one of these, and nothing else changes it. */
export type Fact =
  | { type: 'opened'; n: number; phone: string; lang: Lang; name?: string; address?: string }
  | { type: 'heard'; id: string; external: string; text: string; alt?: Partial<Both>; tap?: Tap }
  | { type: 'heard_again'; external: string }
  | { type: 'read'; ids: string[]; reading: Reading }
  | { type: 'responded' }
  | { type: 'said'; id: string; text: string; alt?: Partial<Both>; lines: Line[]; card?: Card }
  | { type: 'delivered'; id: string; ref: string; repeated?: boolean }
  | { type: 'quoted'; version: number; lines: QuoteLine[]; off: number; total: Cents | null; approved: boolean }
  | { type: 'asked_owner'; decision: Decision }
  | { type: 'settled'; decision: string; settlement: Settlement }
  | { type: 'accepted'; version: number }
  | { type: 'times'; slots: Slot[] }
  | { type: 'other_times'; from?: Ms; weekday?: number; exact?: boolean }
  | { type: 'chose'; slot: Slot }
  | { type: 'booked'; ref: string; repeated?: boolean }
  | { type: 'taken'; slot: Slot }
  | { type: 'leave'; why: 'move' | 'cancel' }
  /** `closed`: the job ended with a date in the calendar, and the date goes too. */
  | { type: 'unbooked'; slot: Slot; why: 'move' | 'cancel' | 'closed' }
  | { type: 'work_done' }
  | { type: 'work_not_done'; next: Ms }
  | { type: 'invoiced'; number: number; total: Cents }
  | { type: 'invoice_ready'; ref: string; repeated?: boolean }
  | { type: 'paid'; external: string; amount: Cents }
  | { type: 'paid_again'; external: string }
  /** Money that does not fit: another amount, or for an invoice that was already paid. */
  | { type: 'odd_payment'; external: string; number: number; amount: Cents }
  | { type: 'nudged' }
  | { type: 'closed'; as: Closed }
  /** `aside`: only to answer them. When nothing is left to answer, it ends again as it had ended. */
  | { type: 'reopened'; aside?: boolean }
  | { type: 'hold'; on: boolean }
  | { type: 'failed'; act: string; service: ServiceId; attempt: number; next: Ms | null }
  /** The service answered that no: trying again would change nothing. */
  | { type: 'refused'; act: string; service: ServiceId; reason: string; /** A message that the service had taken, and that never arrived. */ message?: string }
  | { type: 'sorry'; service: ServiceId }
  | { type: 'expired'; version: number }
  /** The owner was told: of a decision, of a service that does not answer, or of how the day went. */
  | { type: 'alerted'; key: string; decision?: string; repeated?: boolean }
  | { type: 'agent'; agent: AgentId; on: boolean }
  | { type: 'rule'; rule: keyof Rules; from: number; to: number }
  | { type: 'service'; service: ServiceId; ok: boolean; probe?: Ms }
  | { type: 'learned'; topic: Topic }
  | { type: 'forgot'; topic: string };

export type Event = { seq: number; at: Ms; job: string | null; by: Who } & Fact;

export type ServiceState = { ok: boolean; since?: Ms; probe?: Ms; tries: number };

/** Everything that the company knows now. */
export type State = {
  company: Company;
  rules: Rules;
  topics: Topic[];
  jobs: Map<string, Job>;
  /** Agents that the owner paused. */
  paused: Set<AgentId>;
  services: Record<ServiceId, ServiceState>;
  /** The numbers that outside services gave to messages and payments: the same one is never taken twice. */
  seen: Set<string>;
  /** Alerts that already went to the owner. */
  alerted: Set<string>;
  nextJob: number;
  nextInvoice: number;
  seq: number;
  /** What happened to the company and not to one job. */
  log: Event[];
};
