/**
 * One profile section's read. The loaders throw on a failed read so nothing
 * built on it is cached; this catches outside the cache, logs, and lets the
 * section say it could not be loaded while the rest of the page renders.
 */
export type SettledRead<T> = { ok: true; value: T } | { ok: false };

export async function settleRead<T>(what: string, read: Promise<T>): Promise<SettledRead<T>> {
  try {
    return { ok: true, value: await read };
  } catch (err) {
    console.error(`[player profile] ${what} read failed`, err);
    return { ok: false };
  }
}
