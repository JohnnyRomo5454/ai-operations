import type { Notes } from './database.ts';

/** What was spent today in the model. It is in the database, so a restart does not give the money back. */
export class Budget {
  readonly #notes: Notes;
  readonly #limit: number;
  readonly #today: () => string;
  #held = 0;

  constructor({ notes, dollarsPerDay, today }: { notes: Notes; dollarsPerDay: number; today: () => string }) {
    this.#notes = notes;
    this.#limit = dollarsPerDay;
    this.#today = today;
  }

  get spent(): number {
    const [day, dollars] = (this.#notes.get('spent') ?? '').split(' ');
    return day === this.#today() ? Number(dollars) : 0;
  }

  /** Sets apart the most that a call can cost, before making it: two at once cannot spend the same dollar. */
  hold(most: number): ((real: number) => void) | null {
    if (this.spent + this.#held + most > this.#limit) return null;
    this.#held += most;
    let open = true;
    return (real) => {
      if (!open) return;
      open = false;
      this.#held -= most;
      // A cost that makes no sense counts as the most: otherwise one strange answer would open the budget for good.
      this.#notes.set('spent', `${this.#today()} ${this.spent + (Number.isFinite(real) && real >= 0 ? real : most)}`);
    };
  }
}
