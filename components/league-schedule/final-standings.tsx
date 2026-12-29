import { Panel } from "@/components/dashboard-panel";
import type { FinalStandings as Standings } from "@/lib/league-schedule/final-standings";
import { FinalStandingsRow } from "./final-standings-row";

const TITLE: Record<Standings["state"], string> = {
  hidden: "",
  no_bracket: "Finishing places",
  in_progress: "Finishing places so far",
  final: "Final standings",
  unrecorded: "Finishing places",
};

/**
 * Where everyone finished, or can still finish. One ordered list; when the
 * season is over its first three items are the podium. Server component.
 */
export function FinalStandings({
  standings,
  ownRosterId,
}: {
  standings: Standings;
  ownRosterId: number | null;
}) {
  const { state, notes, rows } = standings;
  if (state === "hidden") return null;

  const locked = rows.filter((r) => r.locked).length;
  const status =
    state === "final"
      ? "The season is over. Every place is recorded."
      : rows.length === 0
        ? null
        : state === "unrecorded"
          ? `${locked} of ${rows.length} places ${locked === 1 ? "was" : "were"} recorded.`
          : `${locked} of ${rows.length} places ${locked === 1 ? "is" : "are"} locked.`;
  const podium = state === "final" && rows.length >= 3;

  return (
    <Panel id="final-standings" title={TITLE[state]} headingFocusable>
      {status && <p className="text-sm font-semibold text-ink">{status}</p>}
      {notes.map((note) => (
        <p key={note} className="mt-1 text-sm leading-relaxed text-ink-muted">
          {note}
        </p>
      ))}
      {rows.length > 0 && (
        <ol role="list" className="mt-4 grid gap-x-3 gap-y-0 sm:grid-cols-3">
          {rows.map((row, i) => (
            <FinalStandingsRow
              key={row.id}
              row={row}
              own={row.id === ownRosterId}
              state={state}
              champion={state === "final" && !standings.byRecord && row.best === 1}
              bestRecord={standings.byRecord === true && row.best === 1}
              podium={podium && i < 3}
              strip={state === "final" ? null : rows.length}
            />
          ))}
        </ol>
      )}
    </Panel>
  );
}
