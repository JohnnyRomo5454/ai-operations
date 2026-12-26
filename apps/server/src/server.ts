import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { constants, createGzip, gzipSync } from 'node:zlib';
import type { Engine, Event, Lang } from '@operations/engine';
import { act } from './actions.ts';
import { customerPage, PAGE_STYLE, tapFrom } from './customer.ts';
import { isSigned } from './messages.ts';
import type { Doors } from './office.ts';
import type { Sessions } from './sessions.ts';
import { isFromTwilio, lostFrom, messageFrom } from './twilio.ts';

export type OfficeOptions = {
  engine: Engine;
  sessions: Sessions;
  doors: Doors;
  secret: string;
  /** The token of Twilio, when it is the one that brings the messages. */
  twilio: string | undefined;
  url: string;
  lang: Lang;
  proxy: boolean;
  /** The folder with the screens, already built. */
  screens: string;
  /** Everything about the jobs that ended long ago and have these words. */
  older: (text: string) => Event[];
  /** Something arrived: the agents may have work. */
  go: () => void;
  /** Hours, codes and paths. Never what somebody wrote. */
  log: (line: { status: number; method: string; path: string; ms: number }) => void;
};

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const SCREEN_POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const PAGE_POLICY = "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const WINDOWS = 50;

/** The only door: the screens of the owner, the page of each customer, and what other systems send. */
export function createOffice(options: OfficeOptions): Server {
  const { engine, sessions, doors, secret, twilio, url, lang, proxy, screens, older, go, log } = options;
  const secure = url.startsWith('https://');
  const files = readScreens(screens);
  /** Changes with each new version of the screens. */
  const build = createHash('sha256').update(files.get('/office.html')?.body ?? '').digest('hex').slice(0, 12);
  let windows = 0;

  const server = createServer((request, response) => {
    const start = Date.now();
    const { pathname, searchParams } = addressOf(request.url);
    // The name of a customer's page is a key, so it does not go to the log.
    response.on('finish', () => log({ status: response.statusCode, method: request.method ?? '', path: pathname.replace(/^\/c\/.+/, '/c/…'), ms: Date.now() - start }));
    response.setHeader('x-content-type-options', 'nosniff');
    response.setHeader('referrer-policy', 'no-referrer');
    if (secure) response.setHeader('strict-transport-security', 'max-age=31536000');
    handle(request, response, pathname, searchParams).catch(() => {
      if (response.headersSent) response.destroy();
      else answer(response, 500, { problem: 'It could not be done' });
    });
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  return server;

  async function handle(request: IncomingMessage, response: ServerResponse, path: string, query: URLSearchParams): Promise<void> {
    const { method } = request;
    const get = method === 'GET' || method === 'HEAD';
    if (path === '/health' && get) return answer(response, engine.halted ? 503 : 200, { ok: !engine.halted });
    if (path === '/c.css' && get) return send(response, 200, TYPES['.css'] ?? '', PAGE_STYLE, { 'cache-control': 'max-age=3600' });
    if (path.startsWith('/c/')) return customer(request, response, path.slice(3));
    if (path.startsWith('/hooks/')) return hook(request, response, path.slice(7));
    if (path.startsWith('/api/')) return api(request, response, path.slice(5), query);
    if (!get) return answer(response, 405, { problem: 'Not here' });
    const file = files.get(path === '/' ? '/office.html' : path);
    if (!file) return answer(response, 404, { problem: 'There is nothing here' });
    const small = file.small && /\bgzip\b/.test(String(request.headers['accept-encoding'] ?? ''));
    send(response, 200, file.type, small ? (file.small ?? file.body) : file.body, { ...(file.type.startsWith('text/html') ? { 'content-security-policy': SCREEN_POLICY, 'cache-control': 'no-cache' } : { 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' }), ...(file.small ? { vary: 'accept-encoding' } : {}), ...(small ? { 'content-encoding': 'gzip' } : {}) });
  }

  /* ---------- the owner ---------- */

  async function api(request: IncomingMessage, response: ServerResponse, name: string, query: URLSearchParams): Promise<void> {
    const cookie = /(?:^|;\s*)session=([\w-]+)/.exec(request.headers.cookie ?? '')?.[1];
    const keep = (value: string, seconds: number): void => void response.setHeader('set-cookie', `session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure ? '; Secure' : ''}`);
    if (request.method === 'POST') {
      // The cookie already stays at home (SameSite), and this is the second lock: another page cannot send this.
      if (!/^application\/json\b/.test(request.headers['content-type'] ?? '') || (request.headers.origin !== undefined && request.headers.origin !== new URL(url).origin && !sameHost(request))) return answer(response, 403, { problem: 'Not from there' });
      const body = await json(request, 60_000);
      if (body === undefined) return answer(response, 400, { problem: 'It cannot be read' });
      if (name === 'enter') {
        const from = (proxy && String(request.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim()) || request.socket.remoteAddress || '';
        const result = sessions.enter(String((body as { password?: unknown } | null)?.password ?? ''), from);
        if ('no' in result) return answer(response, result.no === 'wait' ? 429 : 401, { problem: result.no });
        keep(result.secret, 30 * 24 * 3_600);
        return answer(response, 200, { ok: true });
      }
      if (!sessions.has(cookie)) return answer(response, 401, { problem: 'enter' });
      if (name === 'leave') {
        sessions.leave(cookie);
        keep('', 0);
        return answer(response, 200, { ok: true });
      }
      if (name !== 'do') return answer(response, 404, { problem: 'There is nothing here' });
      const done = await act(engine, body);
      if (done === null) return answer(response, 400, { problem: 'That cannot be done' });
      go();
      return answer(response, 200, { done });
    }
    if (!sessions.has(cookie)) return answer(response, 401, { problem: 'enter' });
    if (name === 'company') return answer(response, 200, { company: engine.state.company, lang });
    if (name === 'live') return live(request, response, query);
    if (name === 'older') return answer(response, 200, { events: older((query.get('find') ?? '').slice(0, 200)) });
    answer(response, 404, { problem: 'There is nothing here' });
  }

  /** What happened until now, and then each thing when it happens. The screen builds the state with the same code as the engine. */
  async function live(request: IncomingMessage, response: ServerResponse, query: URLSearchParams): Promise<void> {
    if (windows >= WINDOWS) return answer(response, 503, { problem: 'There are too many windows open' });
    windows += 1;
    const small = /\bgzip\b/.test(String(request.headers['accept-encoding'] ?? ''));
    response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no', ...(small ? { 'content-encoding': 'gzip' } : {}) });
    const zip = small ? createGzip({ flush: constants.Z_SYNC_FLUSH }) : null;
    zip?.pipe(response);
    const out = zip ?? response;
    /** False when the window cannot keep up. */
    const tell = (event: string, data: string, id?: number): boolean => out.write(`${id === undefined ? '' : `id: ${id}\n`}event: ${event}\ndata: ${data}\n\n`);
    const busy = (): string => JSON.stringify([...engine.busy].map(([job, { act: doing, by }]) => [job, by, doing]));

    let gone = false;
    let last = '';
    let carryOn: (() => void) | undefined;
    out.on('drain', () => carryOn?.());
    /** What happens while the history is on its way waits for its turn: a job is always told in order. */
    let waiting: { events: string; id: number }[] | null = [];
    const stop = engine.subscribe((events) => {
      if (events.length > 0) {
        const one = { events: JSON.stringify(events), id: engine.state.seq };
        if (waiting) waiting.push(one);
        else tell('events', one.events, one.id);
      }
      const now = busy();
      if (!waiting && now !== last) tell('busy', (last = now));
      // A window that does not listen is closed, instead of keeping for it everything that happens. It will call again.
      if (!waiting && out.writableLength + response.writableLength > 8_000_000) response.destroy();
    });
    const beat = setInterval(() => out.write(': \n\n'), 20_000);
    response.on('close', () => {
      gone = true;
      windows -= 1;
      clearInterval(beat);
      stop();
      zip?.destroy();
      carryOn?.();
    });

    tell('hello', JSON.stringify({ seq: engine.state.seq, build }));
    const past = since(engine, Number(request.headers['last-event-id'] ?? query.get('after') ?? 0) || 0);
    for (let from = 0; from < past.length && !gone; from += 400) {
      const some = past.slice(from, from + 400);
      if (!tell('events', JSON.stringify(some), some.at(-1)?.seq)) await new Promise<void>((resolve) => { carryOn = resolve; });
    }
    if (gone) return;
    for (const { events, id } of waiting) tell('events', events, id);
    waiting = null;
    tell('busy', (last = busy()));
  }

  /* ---------- the customer ---------- */

  async function customer(request: IncomingMessage, response: ServerResponse, token: string): Promise<void> {
    const id = doors.open(token);
    const job = id ? engine.state.jobs.get(id) : undefined;
    if (!job) return answer(response, 404, { problem: 'This page is not here' });
    if (request.method === 'POST') {
      const body = await read(request, 2_000);
      const found = body === null ? null : tapFrom(new URLSearchParams(body), job);
      // Two touches in a row have the same name, so the second one changes nothing.
      if (found) {
        await engine.receive({ from: job.phone, text: found.text, external: `page/${job.id}/${found.tap.k}/${found.tap.k === 'accept' ? found.tap.version : found.tap.start}/${job.settled.length}`, lang: job.lang, tap: found.tap });
        go();
        await settled(engine, job.id);
      }
      response.writeHead(303, { location: `/c/${token}`, 'cache-control': 'no-store' });
      return void response.end();
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return answer(response, 405, { problem: 'Not here' });
    send(response, 200, TYPES['.html'] ?? '', customerPage(job, engine.state), { 'content-security-policy': PAGE_POLICY, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' });
  }

  /* ---------- other systems ---------- */

  async function hook(request: IncomingMessage, response: ServerResponse, name: string): Promise<void> {
    if (request.method !== 'POST') return answer(response, 405, { problem: 'Not here' });
    const body = await read(request, 20_000);
    if (body === null) return answer(response, 413, { problem: 'It is too long' });
    if (name === 'twilio' && twilio) {
      const form = new URLSearchParams(body);
      if (!isFromTwilio({ token: twilio, url: `${url}/hooks/twilio`, form, given: request.headers['x-twilio-signature'] })) return answer(response, 401, { problem: 'The signature is not right' });
      const lost = lostFrom(form);
      if (lost) await engine.notDelivered(lost);
      const message = form.has('MessageStatus') ? null : messageFrom(form);
      // Its language is seen in what they write. Until then, the one of the owner is the best guess.
      if (message) await engine.receive({ ...message, lang });
      go();
      // Nothing to say here: the answer goes later, as another message.
      return send(response, 200, 'text/xml; charset=utf-8', '<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
    }
    if (!isSigned(secret, body, request.headers['x-signature'])) return answer(response, 401, { problem: 'The signature is not right' });
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(body) as Record<string, unknown>;
    } catch {
      return answer(response, 400, { problem: 'It is not JSON' });
    }
    if (name === 'messages') {
      const { from, text, id, lang: speaks } = data;
      if (typeof from !== 'string' || !/^[+\d][\d\s().-]{4,24}$/.test(from) || typeof text !== 'string' || typeof id !== 'string' || !id || id.length > 200) return answer(response, 400, { problem: 'It needs: from (a phone), text, and id (the name of this message)' });
      const result = await engine.receive({ from: from.replace(/[\s().-]/g, ''), text, external: id, lang: speaks === 'es' || speaks === 'en' ? speaks : lang });
      go();
      return answer(response, 202, result ?? { ignored: true });
    }
    if (name === 'payments') {
      const { id, number, amount } = data;
      if (typeof id !== 'string' || !id || !Number.isInteger(number) || !Number.isInteger(amount)) return answer(response, 400, { problem: 'It needs: id, number (of the invoice), and amount (in cents)' });
      const changed = await engine.pay({ external: id, number: number as number, amount: amount as number });
      go();
      return answer(response, 202, { changed });
    }
    if (name === 'undelivered') {
      const { ref, reason } = data;
      if (typeof ref !== 'string' || !ref || (reason !== undefined && typeof reason !== 'string')) return answer(response, 400, { problem: 'It needs: ref (what you answered when it was sent), and reason if you know it' });
      const changed = await engine.notDelivered({ ref, reason: reason?.trim() || 'The message service says that it did not arrive' });
      go();
      return answer(response, 202, { changed });
    }
    answer(response, 404, { problem: 'There is nothing here' });
  }
}

/**
 * Everything that a window lacks if it knows until this number. A job that moved since then goes whole: it may have come back
 * from long ago, and then the window never had it. What it already knows, it leaves out by itself.
 */
function since({ state }: Engine, after: number): Event[] {
  const events = state.log.filter(({ seq }) => seq > after);
  for (const { log } of state.jobs.values()) if ((log.at(-1)?.seq ?? 0) > after) events.push(...log);
  return events.sort((a, b) => a.seq - b.seq);
}

/** What is not an address is a page that does not exist. */
function addressOf(text = '/'): { pathname: string; searchParams: URLSearchParams } {
  try {
    return new URL(text.startsWith('/') ? `http://here${text}` : text);
  } catch {
    return { pathname: '/?', searchParams: new URLSearchParams() };
  }
}

/** Waits a moment for the agents, so that the page already shows what they did. */
async function settled(engine: Engine, job: string): Promise<void> {
  const until = Date.now() + 2_500;
  await new Promise((resolve) => setTimeout(resolve, 60));
  while (Date.now() < until && (engine.busy.has(job) || (engine.state.jobs.get(job)?.unread.length ?? 0) > 0)) await new Promise((resolve) => setTimeout(resolve, 40));
}

/** Opened by another name of the same machine: localhost and 127.0.0.1. */
const sameHost = (request: IncomingMessage): boolean => {
  try {
    return new URL(request.headers.origin ?? '').host === request.headers.host;
  } catch {
    return false;
  }
};

function send(response: ServerResponse, status: number, type: string, body: string | Buffer, headers: Record<string, string> = {}): void {
  response.writeHead(status, { 'content-type': type, 'content-length': Buffer.byteLength(body), ...headers });
  response.end(response.req.method === 'HEAD' ? undefined : body);
}
const answer = (response: ServerResponse, status: number, body: object): void => send(response, status, 'application/json; charset=utf-8', JSON.stringify(body), { 'cache-control': 'no-store' });

async function read(request: IncomingMessage, most: number): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > most) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}
async function json(request: IncomingMessage, most: number): Promise<unknown> {
  const body = await read(request, most);
  if (body === null) return undefined;
  try {
    return JSON.parse(body || 'null') as unknown;
  } catch {
    return undefined;
  }
}

type File = { type: string; body: Buffer; small?: Buffer };
/** All the files of the screens are read once. What is not in the list does not exist, whatever the address says. */
function readScreens(folder: string): Map<string, File> {
  const files = new Map<string, File>();
  const walk = (at: string): void => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const path = join(at, entry.name);
      if (entry.isDirectory()) { walk(path); continue; }
      const type = TYPES[extname(entry.name)];
      if (!type) continue;
      const body = readFileSync(path);
      files.set(`/${relative(folder, path).replaceAll('\\', '/')}`, { type, body, ...(type.startsWith('font') ? {} : { small: gzipSync(body) }) });
    }
  };
  walk(folder);
  return files;
}
