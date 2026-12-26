/** Words the bid panels share. Pure and client-safe. */

const STATUS_WORDS: Record<string, string> = {
  IR: "injured reserve",
  PUP: "physically unable to perform",
  SUS: "suspended",
  NA: "not active",
  DNR: "did not report",
  COV: "on the COVID list",
};

/** A Sleeper injury status as words, so a screen reader does not say "ir". */
export function injuryStatusWords(status: string): string {
  return STATUS_WORDS[status.toUpperCase()] ?? status.toLowerCase();
}

/** The all-leagues announcement. A league that could not be read was not checked. */
export function checkedLeaguesMessage(rows: ReadonlyArray<{ unread?: boolean }>): string {
  const unread = rows.filter((r) => r.unread).length;
  const checked = rows.length - unread;
  const done = `Checked ${checked} league${checked === 1 ? "" : "s"}.`;
  return unread === 0 ? done : `${done} ${unread} could not be read.`;
}
