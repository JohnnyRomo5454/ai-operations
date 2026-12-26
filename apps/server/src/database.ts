import { DatabaseSync } from 'node:sqlite';

export type Database = DatabaseSync;

/** Goes up when the tables change. A database written by a newer server is not touched. */
const VERSION = 1;

const TABLES = `
CREATE TABLE IF NOT EXISTS events (
  seq INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  job TEXT,
  who TEXT NOT NULL,
  type TEXT NOT NULL,
  body TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS events_of_a_job ON events (job, seq);

-- What happened does not change. An error is corrected with another event.
CREATE TRIGGER IF NOT EXISTS events_stay BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'What is written does not change'); END;
CREATE TRIGGER IF NOT EXISTS events_remain BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT, 'What is written is not deleted'); END;

-- Jobs that ended long ago. They are not loaded when the server opens, and they come back if their customer writes.
CREATE TABLE IF NOT EXISTS resting (job TEXT PRIMARY KEY, phone TEXT NOT NULL, invoice INTEGER, words TEXT NOT NULL, at INTEGER NOT NULL) STRICT;
CREATE INDEX IF NOT EXISTS resting_phone ON resting (phone);
CREATE INDEX IF NOT EXISTS resting_invoice ON resting (invoice);

-- Everything that was done outside, by its key: the same key is never done again.
CREATE TABLE IF NOT EXISTS done (
  service TEXT NOT NULL,
  key TEXT NOT NULL,
  ref TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (service, key)
) STRICT;

CREATE TABLE IF NOT EXISTS bookings (
  key TEXT PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  crew INTEGER NOT NULL,
  starts INTEGER NOT NULL,
  ends INTEGER NOT NULL,
  title TEXT NOT NULL,
  address TEXT NOT NULL,
  cancelled INTEGER
) STRICT;
CREATE INDEX IF NOT EXISTS bookings_that_come ON bookings (ends);

CREATE TABLE IF NOT EXISTS invoices (
  key TEXT PRIMARY KEY,
  number INTEGER NOT NULL UNIQUE,
  ref TEXT NOT NULL UNIQUE,
  total INTEGER NOT NULL,
  at INTEGER NOT NULL
) STRICT;

-- The link of each customer to their own page. Who has the link sees that job, and only that one.
CREATE TABLE IF NOT EXISTS doors (job TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE) STRICT;

-- The sessions of the owner. Only a hash is kept: with a copy of the database nobody can enter.
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, until INTEGER NOT NULL) STRICT;

CREATE TABLE IF NOT EXISTS notes (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
`;

export function openDatabase(file: string): Database {
  const db = new DatabaseSync(file);
  // EXCLUSIVE: a second server on the same file cannot start, and two of them would do everything twice.
  // FULL: when a write returns it is on the disk, also after a power cut.
  db.exec('PRAGMA locking_mode = EXCLUSIVE; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;');
  const { user_version: found } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (found > VERSION) {
    db.close();
    throw new Error(`The database is from a newer version (${found}), and this server knows up to ${VERSION}.`);
  }
  allOrNothing(db, () => {
    db.exec(TABLES);
    db.exec(`PRAGMA user_version = ${VERSION}`);
  });
  return db;
}

/** All of it is saved, or none. */
export function allOrNothing<T>(db: Database, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (problem) {
    db.exec('ROLLBACK');
    throw problem;
  }
}

/** Small things that have to survive a restart. */
export function notes(db: Database): { get(name: string): string | null; set(name: string, value: string): void } {
  const read = db.prepare('SELECT value FROM notes WHERE name = ?');
  const write = db.prepare('INSERT INTO notes (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value');
  return {
    get: (name) => (read.get(name) as { value: string } | undefined)?.value ?? null,
    set: (name, value) => void write.run(name, value),
  };
}
export type Notes = ReturnType<typeof notes>;
