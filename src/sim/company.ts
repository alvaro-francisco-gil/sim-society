/**
 * Whether anybody is still playing (docs/wild.md, "Playing in it"). A game with people goes on while they do: once nobody has
 * been in it for a while it closes at the next sunrise, saved. A cut line is not leaving, so there is time to come back.
 */
export const COME_BACK_MS = 10 * 60_000;

export class Company {
  private since?: number;
  constructor(private now: () => number) {}
  /** Takes in who is online, every few seconds. */
  seen(online: readonly string[]): void { this.since = online.length ? undefined : this.since ?? this.now(); }
  /** Nobody has been here for long enough to say that they have left. */
  gone(): boolean { return this.since !== undefined && this.now() - this.since >= COME_BACK_MS; }
}
