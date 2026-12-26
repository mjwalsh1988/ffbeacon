/** Sleeper did not say which week it is, so nothing can be projected yet. */
export class NflWeekUnknownError extends Error {
  constructor() {
    super("NFL week unknown: Sleeper did not answer");
    this.name = "NflWeekUnknownError";
  }
}
