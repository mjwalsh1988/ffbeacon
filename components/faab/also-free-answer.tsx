import type { AlsoFreeResult } from "@/app/actions/waivers";
import { endSentence } from "@/lib/end-sentence";

export type AlsoFreeState = { status: "loading" } | { status: "done"; result: AlsoFreeResult };

const SCOPE = "Only leagues FF Beacon has synced are checked.";
const CHECKING = "Checking your other leagues.";

/** The answer before the league names: what was found, in one sentence. */
function lead(result: Extract<AlsoFreeResult, { ok: true }>, playerName: string): string {
  if (result.checked === 0) {
    return endSentence(`We hold no other league of yours this season to check for ${playerName}`);
  }
  if (result.free.length === 0) {
    if (result.held) {
      return `${playerName} is not free in any of the other leagues checked.`;
    }
    return `${playerName} is not free in any other league of yours that we hold.`;
  }
  return `${playerName} is also free in:`;
}

/** Which leagues the answer covers, with the count when some were left out. */
function scope(result: Extract<AlsoFreeResult, { ok: true }>): string {
  if (!result.held) return SCOPE;
  return `Checked ${result.checked} of your ${result.held} other leagues. ${SCOPE}`;
}

/** A league as listed and spoken: the name, with the detail that tells it apart. */
function label(league: { name: string; detail?: string }): string {
  return league.detail ? `${league.name} (${league.detail})` : league.name;
}

/** The same answer as one string, for the panel's live region. */
export function alsoFreeSentence(result: AlsoFreeResult, playerName: string): string {
  if (!result.ok) return result.error;
  const names = result.free.map(label).join(", ");
  return `${lead(result, playerName)}${names ? ` ${names}.` : ""} ${scope(result)}`;
}

/** "Also free in" for one priced player (CK-T421). */
export function AlsoFreeAnswer({
  state,
  playerName,
}: {
  state: AlsoFreeState;
  playerName: string;
}) {
  if (state.status === "loading") return <p>{CHECKING}</p>;
  const { result } = state;
  if (!result.ok) return <p className="text-signal-danger">{result.error}</p>;
  return (
    <div className="space-y-1">
      <p>{lead(result, playerName)}</p>
      {result.free.length > 0 && (
        <ul className="list-disc pl-5">
          {result.free.map((l) => (
            <li key={l.sleeperLeagueId}>{label(l)}</li>
          ))}
        </ul>
      )}
      <p className="text-ink-subtle">{scope(result)}</p>
    </div>
  );
}
