// Shared shape for the AP Human Geography 139-question study set.
// Every entry is an original study version of one source question: the prompt and wrong choices are
// rewritten, while the correct answer keeps the source's terminology and tests the same concept.
// The source documents contained no answer key, so every answer here was determined by the app.
// c: 'h' = the concept clearly supports one answer; 'r' = more than one choice is defensible — review with teacher.
export interface SetQ {
  n: number; // original question number (1–139)
  u: string; // unit id
  t: string; // topic id within the unit
  c: 'h' | 'r';
  s?: string; // description of the map, table, chart or photo the source question used
  q: string; // study question
  a: string; // correct answer
  d: [string, string, string]; // three incorrect choices
  e: string; // explanation
  k: string; // clue
  m?: string; // memory tip
  v: string[]; // key vocabulary (terms from the glossary)
  r?: string; // why the answer needs review
}
