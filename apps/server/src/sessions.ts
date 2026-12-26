import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Database } from './database.ts';

const DAYS_30 = 30 * 24 * 3_600_000;
/** Wrong passwords from one address, and from everybody, in a quarter of an hour. The second one is high: a low one would let anybody close the door to the owner. */
const WRONG = { one: 6, all: 300, during: 15 * 60_000 };

/** The door of the owner: one password, sessions that last thirty days, and patience with nobody who guesses. */
export class Sessions {
  readonly #db: Database;
  readonly #now: () => number;
  readonly #salt = randomBytes(16);
  readonly #right: Buffer;
  #wrong: { from: string; at: number }[] = [];

  constructor({ db, password, now }: { db: Database; password: string; now: () => number }) {
    this.#db = db;
    this.#now = now;
    this.#right = scryptSync(password, this.#salt, 32);
  }

  /** The secret of a new session, or why not. */
  enter(password: string, from: string): { secret: string } | { no: 'wrong' | 'wait' } {
    const now = this.#now();
    this.#wrong = this.#wrong.filter(({ at }) => now - at < WRONG.during);
    if (this.#wrong.length >= WRONG.all || this.#wrong.filter((one) => one.from === from).length >= WRONG.one) return { no: 'wait' };
    if (!timingSafeEqual(scryptSync(password.slice(0, 200), this.#salt, 32), this.#right)) {
      this.#wrong.push({ from, at: now });
      return { no: 'wrong' };
    }
    const secret = randomBytes(32).toString('base64url');
    this.#db.prepare('DELETE FROM sessions WHERE until < ?').run(now);
    this.#db.prepare('INSERT INTO sessions (hash, until) VALUES (?, ?)').run(hash(secret), now + DAYS_30);
    return { secret };
  }

  has(secret: string | undefined): boolean {
    if (!secret) return false;
    const found = this.#db.prepare('SELECT until FROM sessions WHERE hash = ?').get(hash(secret)) as { until: number } | undefined;
    return found !== undefined && found.until > this.#now();
  }

  leave(secret: string | undefined): void {
    if (secret) this.#db.prepare('DELETE FROM sessions WHERE hash = ?').run(hash(secret));
  }
}

const hash = (secret: string): string => createHash('sha256').update(secret).digest('hex');
