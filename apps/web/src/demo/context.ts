import { createContext, useContext } from 'react';
import type { Demo } from './demo.ts';

/** Only the demo has it: the phone of the customer, the switches of the services and the clock. */
export const DemoContext = createContext<Demo | null>(null);
export const useDemo = (): Demo | null => useContext(DemoContext);
