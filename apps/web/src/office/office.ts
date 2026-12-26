import { apply, emptyState, knows, type Act, type AgentId, type Company, type Event, type Lang, type Ms, type Rules, type ServiceId, type Settlement, type State } from '@operations/engine';
import type { Desk } from '../desk.ts';

/**
 * The company on its server. The server sends what is written, and the state is built here with the same function as there:
 * what is seen is always what happened, and not a copy that could be old.
 */
export class Office implements Desk {
  readonly state: State;
  readonly lang: Lang;
  version = 0;
  busy = new Map<string, { act: Act; by: AgentId }>();
  /** The line with the server is open. */
  online = false;
  /** The whole history has arrived. */
  ready = false;
  readonly #listeners = new Set<() => void>();
  #build: string | undefined;
  #line: EventSource | undefined;
  #drawn = false;

  private constructor(company: Company, lang: Lang) {
    this.state = emptyState(company);
    this.lang = lang;
  }

  /** Null when nobody has entered. */
  static async open(): Promise<Office | null> {
    const answer = await fetch('/api/company', { credentials: 'same-origin' });
    if (answer.status === 401) return null;
    if (!answer.ok) throw new Error(`The server answered ${answer.status}`);
    const { company, lang } = (await answer.json()) as { company: Company; lang: Lang };
    const office = new Office(company, lang);
    office.#listen();
    return office;
  }

  static async enter(password: string): Promise<'ok' | 'wrong' | 'wait'> {
    const answer = await fetch('/api/enter', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
    return answer.ok ? 'ok' : answer.status === 429 ? 'wait' : 'wrong';
  }
  async leave(): Promise<void> {
    await fetch('/api/leave', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    location.reload();
  }

  get zone(): string { return this.state.company.timeZone; }
  now = (): Ms => Date.now();
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  settle = (decision: string, settlement: Settlement): Promise<boolean> => this.#do({ do: 'settle', decision, settlement });
  takeOver = (job: string): Promise<boolean> => this.#do({ do: 'takeOver', job });
  giveBack = (job: string): Promise<boolean> => this.#do({ do: 'giveBack', job });
  close = (job: string): Promise<boolean> => this.#do({ do: 'close', job });
  write = (job: string, text: string): Promise<boolean> => this.#do({ do: 'write', job, text });
  markPaid = (job: string): Promise<boolean> => this.#do({ do: 'paid', job });
  setAgent = (agent: AgentId, on: boolean): Promise<boolean> => this.#do({ do: 'setAgent', agent, on });
  setRule = (rule: keyof Rules, to: number): Promise<boolean> => this.#do({ do: 'setRule', rule, to });
  forget = (topic: string): Promise<boolean> => this.#do({ do: 'forget', topic });
  tryAgain = async (service: ServiceId): Promise<void> => { await this.#do({ do: 'tryAgain', service }); };

  async #do(action: object): Promise<boolean> {
    try {
      const answer = await fetch('/api/do', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(action) });
      if (answer.status === 401) location.reload();
      return answer.ok && ((await answer.json()) as { done: boolean }).done;
    } catch {
      this.online = false;
      this.#changed();
      return false;
    }
  }

  /** Brings the jobs that ended long ago and have these words. Returns how many. */
  look = async (text: string): Promise<number> => {
    const answer = await fetch(`/api/older?find=${encodeURIComponent(text)}`);
    if (!answer.ok) throw new Error(`The server answered ${answer.status}`);
    const { events } = (await answer.json()) as { events: Event[] };
    this.#add(events);
    return new Set(events.map(({ job }) => job)).size;
  };

  /** After a cut, the line brings again what was in the air: what is already known is not applied twice. */
  #add(events: readonly Event[]): void {
    for (const event of events) if (!knows(this.state, event)) apply(this.state, event);
    this.#changed();
  }

  #listen(): void {
    const line = new EventSource(`/api/live?after=${this.state.seq}`);
    this.#line = line;
    line.addEventListener('events', ({ data }: MessageEvent<string>) => {
      this.#add(JSON.parse(data) as Event[]);
    });
    line.addEventListener('hello', ({ data }: MessageEvent<string>) => {
      const { seq, build } = JSON.parse(data) as { seq: number; build: string };
      // The server has other screens now, or went back to an old copy: this window has to begin again.
      if (seq < this.state.seq || (this.#build !== undefined && build !== this.#build)) reload();
      this.#build = build;
    });
    line.addEventListener('busy', ({ data }: MessageEvent<string>) => {
      this.busy = new Map((JSON.parse(data) as [string, AgentId, Act][]).map(([job, by, act]) => [job, { by, act }]));
      this.online = this.ready = true;
      this.#changed();
    });
    line.onerror = () => {
      this.online = false;
      this.#changed();
      // The browser calls again by itself, except when the server says no: then it may be that the session ended.
      if (line.readyState !== EventSource.CLOSED) return;
      setTimeout(() => {
        if (this.#line !== line) return;
        fetch('/api/company').then((answer) => (answer.status === 401 ? location.reload() : this.#listen())).catch(() => this.#listen());
      }, 3_000);
    };
  }

  #changed(): void {
    if (this.#drawn) return;
    this.#drawn = true;
    setTimeout(() => {
      this.#drawn = false;
      this.version += 1;
      for (const listener of this.#listeners) listener();
    }, 12);
  }
}

/** Not while somebody is writing: what they have written would be lost. */
function reload(): void {
  const field = document.activeElement;
  if ((field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) && field.value) setTimeout(reload, 2_000);
  else location.reload();
}
