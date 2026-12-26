/**
 * A database read behind a draft snapshot failed. A snapshot is permanent, so
 * this must reach the builder as an error and never become a fallback.
 */
export class SnapshotReadError extends Error {
  constructor(what: string, detail: string) {
    super(`${what} read failed: ${detail}`);
    this.name = "SnapshotReadError";
  }
}
