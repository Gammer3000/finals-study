import { APHG } from './aphg';
import { USH } from './ush';

/** Built-in content is identical for every user and read-only: personal edits live in IndexedDB, never in these objects. */
function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o as any)) deepFreeze(v); }
  return o;
}
export const BUILTIN_SUBJECTS = deepFreeze([APHG, USH]);
