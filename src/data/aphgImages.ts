// Pictures (maps, charts, tables, photos) for the AP Human Geography study set, cropped from the
// two uploaded test documents. Only the source material is shown, never the original answer choices.
// Several questions share one picture (e.g. "Questions 62 through 64 refer to the following").
// Questions 1, 2 and 5 have no picture: those images were not in the uploaded files.
const SHARED: Record<number, number> = {
  12: 11, 17: 16, 127: 16, 22: 21, 36: 35, 63: 62, 64: 62, 79: 78, 88: 87, 124: 123, 132: 107, 137: 136, 138: 136,
};
const OWN = [3, 6, 11, 13, 16, 18, 20, 21, 23, 35, 37, 40, 43, 44, 45, 47, 48, 55, 57, 60, 62, 66, 71, 78, 81, 82, 87, 89, 91, 93, 94, 95, 96, 97, 98, 101, 103, 105, 107, 111, 118, 120, 121, 122, 123, 128, 129, 130, 134, 135, 136];
const HAS = new Set(OWN);

/** Path (relative to the app) of the picture for a study-set question, if there is one. */
export function aphgImage(n: number): string | undefined {
  const k = SHARED[n] ?? n;
  return HAS.has(k) ? `./aphg/q${k}.webp` : undefined;
}
