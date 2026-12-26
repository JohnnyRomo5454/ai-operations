import { createHmac, timingSafeEqual } from 'node:crypto';
import { ServiceError, type Job, type Services } from '@operations/engine';
import type { Database } from './database.ts';

/** Proves who wrote a text: only who knows the secret can make this. The same one is used for what comes in and what goes out. */
export const signature = (secret: string, body: string): string => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

export function isSigned(secret: string, body: string, given: unknown): boolean {
  if (typeof given !== 'string') return false;
  const [a, b] = [Buffer.from(signature(secret, body)), Buffer.from(given)];
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A card of the conversation does not fit in a text message, so the message takes a link to it. */
export const withLink = (text: string, job: Job, card: boolean, link: (job: string) => string): string => (card ? `${text}\n${link(job.id)}` : text);

/**
 * Sends each message to one address: a flow of n8n or Make, or a small function in front of the company of messages. It gets
 * `{ key, to, text, lang }`, signed, and answers `{ ref }`. The same `key` can arrive again after a power cut, and then it
 * must answer without sending it twice: `docs/connect.md` has an example.
 */
export function httpMessages({ url, secret, fetch, link }: { url: string; secret: string; fetch: typeof globalThis.fetch; link: (job: string) => string }): Services['messages'] {
  return {
    async send({ key, to, text, lang, job, message }) {
      const body = JSON.stringify({ key, to, text: withLink(text, job, message.card !== undefined, link), lang });
      let response: Response;
      try {
        response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': key, 'x-signature': signature(secret, body) }, body, signal: AbortSignal.timeout(15_000) });
      } catch {
        throw new ServiceError('down', 'The message service did not answer');
      }
      if (response.ok || response.status === 409) {
        const answer = (await response.json().catch(() => null)) as { ref?: unknown; repeated?: unknown } | null;
        return { ref: typeof answer?.ref === 'string' ? answer.ref : key, repeated: response.status === 409 || answer?.repeated === true };
      }
      if (response.status >= 500 || [408, 425, 429].includes(response.status)) throw new ServiceError('down', `The message service answered ${response.status}`);
      throw new ServiceError('refused', `The message service said no (${response.status})`);
    },
  };
}

/** To try the server without any account: what would be sent is shown in the terminal. */
export function printedMessages({ db, print, link }: { db: Database; print: (line: string) => void; link: (job: string) => string }): Services['messages'] {
  const add = db.prepare("INSERT INTO done (service, key, ref, at) VALUES ('messages', ?, ?, ?) ON CONFLICT DO NOTHING");
  return {
    async send({ key, to, text, job, message }) {
      if (add.run(key, key, Date.now()).changes === 0) return { ref: key, repeated: true };
      print(`→ ${to}: ${withLink(text, job, message.card !== undefined, link)}`);
      return { ref: key };
    },
  };
}
