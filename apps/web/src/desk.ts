import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Act, AgentId, Ms, Rules, ServiceId, Settlement, State } from '@operations/engine';

/** What the screens need. In the demo it is an engine that lives in the page; with a server, the same one far away. */
export type Desk = {
  readonly state: State;
  readonly version: number;
  /** What each agent is doing right now, by job. */
  readonly busy: ReadonlyMap<string, { act: Act; by: AgentId }>;
  readonly zone: string;
  now(): Ms;
  subscribe(listener: () => void): () => void;
  settle(decision: string, settlement: Settlement): Promise<boolean>;
  takeOver(job: string): Promise<boolean>;
  giveBack(job: string): Promise<boolean>;
  close(job: string): Promise<boolean>;
  write(job: string, text: string): Promise<boolean>;
  /** The customer paid in another way, such as in cash. */
  markPaid(job: string): Promise<boolean>;
  setAgent(agent: AgentId, on: boolean): Promise<boolean>;
  setRule(rule: keyof Rules, to: number): Promise<boolean>;
  forget(topic: string): Promise<boolean>;
  tryAgain(service: ServiceId): Promise<void>;
  /** Brings from the server the jobs that ended long ago and have these words. The demo has none. */
  look?(text: string): Promise<number>;
};

export const DeskContext = createContext<Desk | null>(null);

/** The desk, and a new drawing each time that something changes in it. */
export function useDesk(): Desk {
  const desk = useContext(DeskContext);
  if (!desk) throw new Error('There is no desk here');
  useSyncExternalStore(desk.subscribe, () => desk.version);
  return desk;
}
