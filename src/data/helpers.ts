import type { Unit, Vocab } from '../types';
type Q = Unit['questions'][number];
export const v = (term: string, def: string, example?: string): Vocab => (example ? { term, def, example } : { term, def });
export const q = (difficulty: 1 | 2 | 3, stem: string, choices: string[], answer: number, explanation: string, topic?: string): Q =>
  ({ difficulty, stem, choices, answer, explanation, ...(topic ? { topic } : {}) });
