/**
 * Undoes something when the run is stopped with Ctrl+C or a kill (SIGINT, SIGTERM), not only in its
 * `finally`, which a signal skips. Runs ahead of listeners added earlier; the process exits after the
 * last one (130 for SIGINT, 143 for SIGTERM). Returns the way to drop it once undone normally.
 */
export function onStop(undo: () => void, exit: (code: number) => void = (c) => process.exit(c)): () => void {
  const handlers = (["SIGINT", "SIGTERM"] as const).map((signal) => {
    const handler = () => {
      drop();
      undo();
      if (!process.listenerCount(signal)) exit(signal === "SIGINT" ? 130 : 143);
    };
    return [signal, handler] as const;
  });
  const drop = () => { for (const [s, h] of handlers) process.off(s, h); };
  for (const [s, h] of handlers) process.prependListener(s, h);
  return drop;
}
