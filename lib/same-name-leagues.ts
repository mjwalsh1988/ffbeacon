/**
 * Telling apart two leagues with the same name. Pure.
 *
 * A league gets a detail only when its name, trimmed and case-folded, matches
 * another listed league or the league the reader is on. The reader's own record
 * is what differs: leagues that share a name usually share a size and type.
 */

export type NamedLeague = {
  id: string;
  name: string;
  /** Null when we do not hold the league's size. */
  teams: number | null;
  /** The reader's own record there. */
  wins: number | null;
  losses: number | null;
  ties: number | null;
};

function fold(name: string): string {
  return name.trim().toLowerCase();
}

/** A record we do not hold is left out. Null when there is nothing to say. */
function detailFor({ teams, wins, losses, ties }: NamedLeague): string | null {
  const parts: string[] = [];
  if (teams !== null) parts.push(`${teams} teams`);
  if (wins !== null && losses !== null) {
    const t = ties ?? 0;
    parts.push(
      wins + losses + t === 0
        ? "no games played"
        : `your record ${wins}-${losses}${t > 0 ? `-${t}` : ""}`,
    );
  }
  return parts.length > 0 ? parts.join(", ") : null;
}

/** The detail to print beside each colliding name, by league id. */
export function sameNameDetails(
  listed: readonly NamedLeague[],
  currentName: string | null,
): Map<string, string> {
  const counts = new Map<string, number>();
  const names = [...listed.map((l) => l.name), ...(currentName ? [currentName] : [])];
  for (const name of names) counts.set(fold(name), (counts.get(fold(name)) ?? 0) + 1);
  const details = new Map<string, string>();
  for (const league of listed) {
    if ((counts.get(fold(league.name)) ?? 0) < 2) continue;
    const detail = detailFor(league);
    if (detail) details.set(league.id, detail);
  }
  return details;
}
