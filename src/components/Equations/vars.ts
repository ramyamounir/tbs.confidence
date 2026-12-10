import { createContext } from 'react';

/**
 * Values of the variables of the equations for one hypothesis at one step, keyed by variable
 * name, and the variable under the pointer (shared by the equations and the list of values).
 */
export interface VarState {
  values: Record<string, string>;
  hover: string | null;
  setHover(name: string | null): void;
}

export const VarContext = createContext<VarState | null>(null);
