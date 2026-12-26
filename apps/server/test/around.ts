import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vitest';
import { apply, emptyState, knows, moment, type Event, type State } from '@operations/engine';
import { larkmere } from '../../../companies/larkmere.ts';
import { larkmereWords } from '../../../companies/larkmere.words.ts';
import { signature } from '../src/messages.ts';
import { openOffice, type Around, type Office } from '../src/open.ts';
import type { Settings } from '../src/settings.ts';
import { PASSWORD, SECRET } from './machine.ts';

export { PASSWORD, SECRET };

export const TOKEN = '123456:a-false-token-of-telegram';
export const OWNER = '7001';
/** Tuesday, January 5, 2027, 10:00 in the morning of the company. */
export const TUESDAY = moment(larkmere.timeZone, 2027, 1, 5, 10);
export const PHONE = '+15550142';

export function folder(): string {
  const path = mkdtempSync(join(tmpdir(), 'operations-'));
  onTestFinished(() => rmSync(path, { recursive: true, force: true }));
  return path;
}

export type Press = { text: string; callback_data?: string; url?: string };
type Sent = { key: string; to: string; text: string; lang: string };

/** The companies outside, false: they remember what they received, and fail when they are told to. */
export class Outside {
  /** Every call to the address of the messages, with the repeated ones. */
  calls: { body: Sent; signed: boolean }[] = [];
  /** What the customers got: each key once. */
  delivered = new Map<string, Sent>();
  /** Every call to Telegram. */
  telegram: { method: string; body: Record<string, unknown> }[] = [];
  /** What to answer instead of doing it. */
  gateway: ((body: Sent) => Response | null) | null = null;
  bot: ((method: string) => Response | null) | null = null;
  model: ((body: Record<string, unknown>) => Response) | null = null;
  #updates: { update_id: number }[] = [];
  #heard: (() => void) | undefined;
  #message = 500;

  texts = (to = PHONE): string[] => [...this.delivered.values()].filter((sent) => sent.to === to).map(({ text }) => text);
  /** The alerts that the owner has in the phone, the last one at the end. */
  alerts = (): { text: string; buttons: Press[]; id: number }[] => this.telegram.filter(({ method }) => method === 'sendMessage').map(({ body }) => ({ text: String(body['text']), buttons: ((body['reply_markup'] as { inline_keyboard: Press[][] } | undefined)?.inline_keyboard ?? []).flat(), id: Number(body['id']) }));

  /** The owner, or somebody else, touches a button. */
  press(data: string, chat = OWNER): void {
    this.update({ callback_query: { id: `q${this.#updates.length}`, data, message: { message_id: this.#message, chat: { id: Number(chat) }, text: 'The alert' } } });
  }
  update(what: object): void {
    this.#updates.push({ update_id: 900 + this.#updates.length, ...what });
    this.#heard?.();
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const text = String(init?.body ?? '');
    const body = JSON.parse(text) as Record<string, unknown>;
    if (url === 'https://gateway.test/messages') {
      const sent = body as Sent;
      this.calls.push({ body: sent, signed: new Headers(init?.headers).get('x-signature') === signature(SECRET, text) });
      const instead = this.gateway?.(sent);
      if (instead) return instead;
      const repeated = this.delivered.has(sent.key);
      if (!repeated) this.delivered.set(sent.key, sent);
      return Response.json({ ref: `sms-${sent.key}`, repeated });
    }
    if (url.startsWith('https://api.telegram.org/')) {
      const method = url.split('/').at(-1) ?? '';
      if (method === 'getUpdates') return this.#next(Number(body['offset']), init?.signal ?? undefined);
      const instead = this.bot?.(method);
      if (instead) return instead;
      this.telegram.push({ method, body: { ...body, id: ++this.#message } });
      return Response.json({ ok: true, result: method === 'sendMessage' ? { message_id: this.#message } : true });
    }
    if (url === 'https://api.anthropic.com/v1/messages' && this.model) return this.model(body);
    throw new TypeError(`Nobody answers at ${url.replace(TOKEN, '…')}`);
  };

  /** As the real one: it waits until there is something, or until it is hung up. */
  async #next(offset: number, signal?: AbortSignal): Promise<Response> {
    for (;;) {
      if (signal?.aborted) throw new DOMException('Hung up', 'AbortError');
      const instead = this.bot?.('getUpdates');
      if (instead) return instead;
      const result = this.#updates.filter(({ update_id }) => update_id >= offset);
      if (result.length > 0) return Response.json({ ok: true, result });
      await new Promise<void>((resolve) => {
        this.#heard = resolve;
        signal?.addEventListener('abort', () => resolve(), { once: true });
      });
    }
  }
}

export type Opened = Office & {
  outside: Outside;
  clock: { now: number };
  base: string;
  /** The folder with the database. */
  data: string;
  printed: string[];
  /** Time goes by, and everything that had to happen in between happens at its hour. */
  until(at: number): Promise<void>;
  /** The agents finish what they have now. */
  quiet(): Promise<void>;
  /** A customer writes, through the door of the messages. */
  hears(text: string, id: string, from?: string): Promise<Response>;
  hook(name: string, body: object, change?: { secret?: string; body?: string }): Promise<Response>;
};

export async function open({ settings = {}, around = {}, outside = new Outside(), clock = { now: TUESDAY }, data = folder() }: { settings?: Partial<Settings>; around?: Partial<Around>; outside?: Outside; clock?: { now: number }; data?: string } = {}): Promise<Opened> {
  const printed: string[] = [];
  const screens = folder();
  writeFileSync(join(screens, 'office.html'), '<!doctype html><title>Office</title>');
  const office = await openOffice(
    { port: 0, folder: data, screens, url: 'https://office.test', lang: 'en', password: PASSWORD, secret: SECRET, proxy: false, messages: 'https://gateway.test/messages', telegram: { token: TOKEN, chat: OWNER }, ...settings },
    { company: larkmere, words: larkmereWords, fetch: outside.fetch as typeof globalThis.fetch, now: () => clock.now, print: (line) => printed.push(line), ...around },
  );
  await new Promise<void>((resolve) => office.server.listen(0, '127.0.0.1', resolve));
  let closed = false;
  const close = async (): Promise<void> => { if (!closed) { closed = true; await office.close(); } };
  onTestFinished(close);
  const base = `http://127.0.0.1:${(office.server.address() as AddressInfo).port}`;
  const quiet = async (): Promise<void> => { office.go(); await office.engine.run(); };
  const hook: Opened['hook'] = (name, data, { secret = SECRET, body = JSON.stringify(data) } = {}) => fetch(`${base}/hooks/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': signature(secret, JSON.stringify(data)) }, body });
  return {
    ...office, close, outside, clock, base, data, printed, quiet, hook,
    async until(at) {
      for (;;) {
        await quiet();
        const wake = office.engine.nextWake();
        if (wake === null || wake > at) break;
        clock.now = Math.max(clock.now, wake);
      }
      clock.now = Math.max(clock.now, at);
      await quiet();
    },
    async hears(text, id, from = PHONE) {
      const answer = await hook('messages', { from, text, id });
      clock.now += 1_500;
      await quiet();
      return answer;
    },
  };
}

/** Opens the door with the password, and returns how to ask for things after that. */
export async function enter(base: string, password = PASSWORD): Promise<{ cookie: string; get: (path: string) => Promise<Response>; post: (path: string, body: unknown, headers?: Record<string, string>) => Promise<Response>; act: (action: object) => Promise<{ status: number; done?: boolean }> }> {
  const answer = await fetch(`${base}/api/enter`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
  if (!answer.ok) throw new Error(`The door said ${answer.status}`);
  const cookie = answer.headers.get('set-cookie')?.split(';')[0] ?? '';
  const get = (path: string): Promise<Response> => fetch(`${base}${path}`, { headers: { cookie } });
  const post = (path: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> => fetch(`${base}${path}`, { method: 'POST', headers: { cookie, 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { cookie, get, post, act: async (action) => { const response = await post('/api/do', action); return { status: response.status, ...((await response.json()) as { done?: boolean }) }; } };
}

/** Listens as the screens do, and builds the state with what arrives. */
export async function listen(base: string, cookie: string, after = 0, state: State = emptyState(larkmere)): Promise<{ state: State; numbers: number[]; stop: () => void; until: (seq: number) => Promise<void> }> {
  const gone = new AbortController();
  onTestFinished(() => gone.abort());
  const response = await fetch(`${base}/api/live?after=${after}`, { headers: { cookie, 'accept-encoding': 'gzip' }, signal: gone.signal });
  if (!response.ok || !response.body) throw new Error(`The line said ${response.status}`);
  const numbers: number[] = [];
  void (async () => {
    let rest = '';
    const decoder = new TextDecoder();
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      rest += decoder.decode(chunk, { stream: true });
      const parts = rest.split('\n\n');
      rest = parts.pop() ?? '';
      for (const part of parts) {
        if (!/^event: events$/m.test(part)) continue;
        for (const event of JSON.parse(/^data: (.*)$/m.exec(part)?.[1] ?? '[]') as Event[]) {
          if (knows(state, event)) continue;
          numbers.push(event.seq);
          apply(state, event);
        }
      }
    }
  })().catch(() => undefined);
  return {
    state, numbers, stop: () => gone.abort(),
    async until(seq) {
      for (let tries = 0; tries < 300 && state.seq < seq; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
      if (state.seq < seq) throw new Error(`It stayed at ${state.seq}, and ${seq} was expected`);
    },
  };
}
