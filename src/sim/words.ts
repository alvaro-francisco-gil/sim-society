/** Words a text's sense does not hang on. */
const FILLER = new Set("the and for with our your you are was were has have had will should need needs must can get got then next first here there now when what which who that this they them him her his its from into onto about also just all".split(" "));
/** The words that carry what a text says. */
export const contentWords = (s: string): string[] => (s.toLowerCase().match(/[a-z0-9_-]+/g) ?? []).filter((w) => w.length >= 3 && !FILLER.has(w));
