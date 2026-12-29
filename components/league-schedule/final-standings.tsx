import { Panel } from "@/components/dashboard-panel";
import type { FinalStandings as Standings } from "@/lib/league-schedule/final-standings";
import { FinalStandingsRow } from "./final-standings-row";
import { ordinal } from "./format";
import { StandingsChampionCard } from "./standings-champion-card";
import { StandingsGroup } from "./standings-group";
import { StandingsLockedTile } from "./standings-locked-tile";
import { StandingsPlaceLine } from "./standings-place-line";
import { StandingsPodiumTile } from "./standings-podium-tile";
import { StandingsSummary } from "./standings-summary";

const TITLE: Record<Standings["state"], string> = {
  hidden: "",
  no_bracket: "Finishing places",
  in_progress: "Finishing places so far",
  final: "Final standings",
  unrecorded: "Finishing places",
};

const TILES = "mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3";

/**
 * Where everyone finished, or can still finish. A finished league is one list in
 * place order, its first three the podium. Until then the teams are grouped by
 * what is left to them. Server component.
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

  const count = rows.length;
  const locked = rows.filter((r) => r.locked);
  const open = rows.filter((r) => !r.locked);
  const contenders = open.filter((r) => r.best === 1);
  const others = open.filter((r) => r.best !== 1);
  const running = state === "in_progress";
  const unrecorded = state === "unrecorded";
  const byRecord = standings.byRecord === true;
  const podium = count >= 3;
  const status =
    state === "final"
      ? "The season is over. Every place is recorded."
      : unrecorded && count > 0
        ? `${locked.length} of ${count} places ${locked.length === 1 ? "was" : "were"} recorded.`
        : null;

  const openRow = (row: Standings["rows"][number], lamp = false) => (
    <FinalStandingsRow
      key={row.id}
      row={row}
      own={row.id === ownRosterId}
      count={count}
      unrecorded={unrecorded}
      lamp={lamp}
    />
  );
  const lockedGroup = (title: string) =>
    locked.length > 0 && (
      <StandingsGroup id="final-standings-locked" title={title} listClassName={TILES}>
        {locked.map((row) => (
          <StandingsLockedTile
            key={row.id}
            row={row}
            own={row.id === ownRosterId}
            count={count}
          />
        ))}
      </StandingsGroup>
    );

  return (
    <Panel id="final-standings" title={TITLE[state]} headingFocusable>
      {status && <p className="text-sm font-semibold text-ink">{status}</p>}
      {running && (
        <StandingsSummary
          locked={locked.length}
          total={count}
          contenders={contenders.length}
          gamesLeft={standings.gamesLeft}
        />
      )}
      {notes.map((note) => (
        <p
          key={note}
          className={`${running ? "mt-4" : "mt-1"} text-sm leading-relaxed text-ink-muted`}
        >
          {note}
        </p>
      ))}

      {(running || unrecorded) && open.length > 0 && (
        <p className="mt-6 text-sm leading-relaxed text-ink-muted">
          {`Each bar runs from 1st to ${ordinal(count)}. The filled part is where a team ${unrecorded ? "could have finished" : "can still finish"}.`}
        </p>
      )}

      {running && (
        <>
          {contenders.length > 0 && (
            <StandingsGroup id="final-standings-contenders" title="Can still win the title" band>
              {contenders.map((row) => openRow(row, true))}
            </StandingsGroup>
          )}
          {others.length > 0 && (
            <StandingsGroup id="final-standings-open" title="Playing for a place">
              {others.map((row) => openRow(row))}
            </StandingsGroup>
          )}
          {lockedGroup("Locked in")}
        </>
      )}

      {unrecorded && (
        <>
          {open.length > 0 && (
            <StandingsGroup id="final-standings-open" title="Place not recorded">
              {open.map((row) => openRow(row))}
            </StandingsGroup>
          )}
          {lockedGroup("Recorded")}
        </>
      )}

      {state === "final" && count > 0 && (
        <ol role="list" className="mt-6 grid gap-3 sm:grid-cols-2">
          {rows.map((row, i) => {
            const own = row.id === ownRosterId;
            if (podium && i === 0) {
              return (
                <StandingsChampionCard key={row.id} row={row} own={own} byRecord={byRecord} />
              );
            }
            if (podium && i < 3) return <StandingsPodiumTile key={row.id} row={row} own={own} />;
            return (
              <StandingsPlaceLine
                key={row.id}
                row={row}
                own={own}
                champion={!byRecord && row.best === 1}
                bestRecord={byRecord && row.best === 1}
              />
            );
          })}
        </ol>
      )}
    </Panel>
  );
}
