import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { signature } from '../src/messages.ts';

/* The real program in its own process, and a company of messages for it. Also for the tests with a browser. */

export const MAIN = join(import.meta.dirname, '../src/main.ts');
export const PASSWORD = 'correct-horse-battery';
export const SECRET = 'a-secret-of-forty-characters-for-tests-1';
export const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export type Gateway = { url: string; asked: string[]; phones: Map<string, string[]>; hang: { next: ((key: string) => void) | null }; stop: () => void };

/** A company of messages with a memory: it sends each key once, and remembers all the times that it was asked. */
export async function gateway(): Promise<Gateway> {
  const asked: string[] = [];
  const phones = new Map<string, string[]>();
  const sent = new Set<string>();
  const hang: Gateway['hang'] = { next: null };
  const server = createServer((request, response) => {
    let text = '';
    request.on('data', (chunk) => (text += String(chunk)));
    request.on('end', () => {
      const { key, to, text: words } = JSON.parse(text) as { key: string; to: string; text: string };
      asked.push(key);
      const repeated = sent.has(key);
      if (!repeated) { sent.add(key); phones.set(to, [...(phones.get(to) ?? []), words]); }
      if (hang.next) { const cut = hang.next; hang.next = null; cut(key); return; }
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ref: `sms-${key}`, repeated }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/messages`, asked, phones, hang, stop: () => { server.closeAllConnections(); server.close(); } };
}

/** A port that is free now. */
async function port(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port: found } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return found;
}

export type Machine = {
  base: string;
  data: string;
  on: () => Promise<void>;
  /** As the power does: without warning. */
  cut: () => Promise<void>;
  /** As it is closed on purpose. Returns the code of the exit. */
  leave: () => Promise<number | null>;
  hears: (from: string, text: string, id: string) => Promise<void>;
  stop: () => void;
};

/** `screens` is the folder with the built ones; without it, a page with nothing. */
export async function machine({ messages, screens }: { messages: string; screens?: string }): Promise<Machine> {
  const data = mkdtempSync(join(tmpdir(), 'operations-machine-'));
  if (!screens) writeFileSync(join(data, 'office.html'), '<!doctype html><title>Office</title>');
  const at = await port();
  const base = `http://127.0.0.1:${at}`;
  let child: ChildProcess | undefined;
  const gone = (): Promise<number | null> => new Promise((resolve) => { if (!child || child.exitCode !== null || child.signalCode !== null) resolve(child?.exitCode ?? null); else child.once('exit', (code) => resolve(code)); });
  return {
    base, data,
    async on() {
      child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', MAIN], { env: { PATH: process.env['PATH'], PORT: String(at), PUBLIC_URL: base, DATA_FOLDER: data, SCREENS_FOLDER: screens ?? data, OWNER_PASSWORD: PASSWORD, HOOK_SECRET: SECRET, MESSAGES_URL: messages }, stdio: ['ignore', 'pipe', 'pipe'] });
      let said = '';
      child.stderr?.on('data', (chunk) => (said += String(chunk)));
      child.stdout?.resume();
      for (let tries = 0; tries < 400; tries++) {
        if (child.exitCode !== null) throw new Error(`It did not start: ${said}`);
        if (await fetch(`${base}/health`).then(({ ok }) => ok, () => false)) return;
        await pause(25);
      }
      throw new Error(`It did not answer: ${said}`);
    },
    async cut() { child?.kill('SIGKILL'); await gone(); },
    async leave() { child?.kill('SIGTERM'); return gone(); },
    /** As a company of messages does: it insists with the same name until somebody says that it arrived. */
    async hears(from, text, id) {
      const body = JSON.stringify({ from, text, id });
      for (let tries = 0; tries < 400; tries++) {
        if (await fetch(`${base}/hooks/messages`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': signature(SECRET, body) }, body }).then(({ ok }) => ok, () => false)) return;
        await pause(25);
      }
      throw new Error('Nobody took the message');
    },
    stop() { child?.kill('SIGKILL'); rmSync(data, { recursive: true, force: true }); },
  };
}
