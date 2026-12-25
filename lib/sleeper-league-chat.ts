/**
 * Sleeper's league object carries the tail of the league chat: the last message,
 * its attachment, and who wrote it. None of it is ever stored (audit 11). This
 * is the one exception to keeping the full original object in metadata, and it
 * applies to every write of a league object. Matched by prefix, because the
 * exact set of fields is Sleeper's to change.
 */
const CHAT_KEY_PREFIXES = ["last_message", "last_author"];

export function withoutLeagueChat<T extends object>(league: T): T {
  return Object.fromEntries(
    Object.entries(league).filter(
      ([key]) => !CHAT_KEY_PREFIXES.some((prefix) => key.startsWith(prefix)),
    ),
  ) as T;
}
