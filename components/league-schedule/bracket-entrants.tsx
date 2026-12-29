import { Trophy } from "lucide-react";
import type { BracketView } from "@/lib/league-schedule/bracket";
import { ownerLine } from "@/lib/team-label";
import { CHIP } from "./format";

/**
 * Columns that leave as few tiles as possible on a last row, never so many that
 * a tile is narrower than about 9.5rem.
 */
const COLUMNS: Record<number, string> = {
  4: "grid-cols-2 md:grid-cols-4",
  5: "grid-cols-2 sm:grid-cols-3 xl:grid-cols-5",
  6: "grid-cols-2 sm:grid-cols-3",
  7: "grid-cols-2 md:grid-cols-4",
  8: "grid-cols-2 md:grid-cols-4",
};

/** Who is in one bracket, a tile per team. Server component. */
export function BracketEntrants({
  view,
  ownRosterId,
}: {
  view: BracketView;
  ownRosterId: number | null;
}) {
  const championship = view.style === "championship";
  // With no seed at all, say so once instead of on every team.
  const seeded = championship && view.entrants.some((entrant) => entrant.seed !== null);
  return (
    <>
      <h3 className="ss-display text-2xl text-ink">Who is in it</h3>
      {championship && !seeded && (
        <p className="mt-2 text-sm text-ink-muted">Seeds are not available for this bracket.</p>
      )}
      <ul
        role="list"
        className={`mt-3 grid gap-2 ${COLUMNS[view.entrants.length] ?? "grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]"}`}
      >
        {view.entrants.map((entrant) => {
          const { team } = entrant;
          const owner = ownerLine(team.teamName, team.ownerHandle);
          const own = team.rosterId === ownRosterId;
          const champion = championship && entrant.status === "Champion";
          return (
            <li key={team.rosterId} className={`min-w-0 p-3 ${own ? "ss-row-mine" : "bg-wash"}`}>
              {seeded &&
                (entrant.seed === null ? (
                  <p className="ss-label text-ink-muted">Seed not available</p>
                ) : (
                  <p className="ss-display text-[28px] text-ink">
                    <span className="ss-label">Seed</span> {entrant.seed}
                  </p>
                ))}
              <p className="mt-1 break-words text-sm font-bold text-ink">{team.teamName}</p>
              {owner && <p className="break-words text-xs text-ink-subtle">{owner}</p>}
              {champion ? (
                <p className="mt-2">
                  <span className="ss-tag ss-tag-ink inline-flex items-center gap-1">
                    <Trophy aria-hidden="true" className="h-3 w-3" />
                    {entrant.status}
                  </span>
                </p>
              ) : (
                <p className="mt-1 text-xs text-ink-muted">{entrant.status}</p>
              )}
              {own && (
                <p className="mt-2">
                  <span className={CHIP}>Your team</span>
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
