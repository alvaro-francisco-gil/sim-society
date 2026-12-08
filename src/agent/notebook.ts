/**
 * What an agent writes down and keeps. An agent's memory is otherwise its last few steps, so
 * nothing it learns survives a long run without this. Bounded: past `maxChars` the oldest notes
 * are dropped, and the notebook says so.
 */
export class Notebook {
  private notes: string[] = [];
  private lost = 0;
  constructor(readonly maxChars = 1500) {}

  /** Adds a note; returns how many the notebook holds. */
  add(text: string): number {
    this.notes.push(text.trim());
    while (this.notes.length > 1 && this.notes.reduce((s, n) => s + n.length, 0) > this.maxChars) { this.notes.shift(); this.lost++; }
    return this.notes.length;
  }

  get entries(): readonly string[] { return this.notes; }

  /** Every note and how many were lost, as plain data. */
  state(): { notes: string[]; lost: number } { return { notes: [...this.notes], lost: this.lost }; }

  /** Puts back a state from state(). */
  restore(s: { notes: readonly string[]; lost: number }): this { this.notes = [...s.notes]; this.lost = s.lost; return this; }

  clear(): void { this.notes = []; this.lost = 0; }

  /** Replaces every note with what the agent rewrote at night: the first lines first, up to
   *  maxChars in all. Returns what was kept. */
  replace(lines: readonly string[], maxChars = this.maxChars): readonly string[] {
    this.clear();
    let used = 0;
    for (const l of lines.map((x) => x.trim()).filter(Boolean)) {
      if (used + l.length > maxChars) break;
      this.notes.push(l);
      used += l.length;
    }
    return this.notes;
  }

  /** For the prompt: every note, oldest first, and a line when some were lost. */
  render(): string {
    if (!this.notes.length) return "Your notebook is empty.";
    return [
      "Your notebook (only you can read it; it is what you keep):",
      ...(this.lost ? [`  (${this.lost} older notes did not fit and were lost)`] : []),
      ...this.notes.map((n) => `  - ${n}`),
    ].join("\n");
  }
}
