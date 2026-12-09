/** A whole number from the command line, at least `min`: `--seed field` once ran with seed NaN (2026-12-10). */
export function wholeNumber(flag: string, text: string, min = 0): number {
  const n = /^\d+$/.test(text) ? Number(text) : NaN;
  if (!Number.isSafeInteger(n) || n < min) throw new Error(`${flag} is a whole number from ${min}, not ${JSON.stringify(text)}`);
  return n;
}
