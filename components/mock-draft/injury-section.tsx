import { currentInjuryText } from "@/lib/mock-draft/injury-words";
import type { InjuryInfo } from "@/lib/mock-draft/types";
import { MissedGames } from "./visuals/missed-games";
import { TableDisclosure } from "./visuals/table-disclosure";

/** The Injuries block of the player card. */
export function InjurySection({ injury }: { injury: InjuryInfo | null }) {
  // Null is data we do not have, which is not the same as a clean report.
  const current = injury ? (currentInjuryText(injury) ?? "None reported") : "Not available";
  const seasons = [...(injury?.missedBySeason ?? [])].sort((a, b) => a.season - b.season);

  return (
    <section>
      <h3 className="ss-display border-b border-line pb-3 text-2xl text-ink">Injuries</h3>
      <p className="mt-3 text-sm text-ink">{current}</p>
      {seasons.length > 0 && (
        <>
          <MissedGames seasons={seasons} />
          <TableDisclosure label="games missed to injury">
            <table className="ss-table mt-3">
              <caption className="sr-only">Games missed to injury by season</caption>
              <thead>
                <tr>
                  <th scope="col">Season</th>
                  <th scope="col">Games missed</th>
                </tr>
              </thead>
              <tbody>
                {seasons.map((row) => (
                  <tr key={row.season}>
                    <th scope="row" className="ss-fig">
                      {row.season}
                    </th>
                    <td className="ss-fig">{row.gamesMissed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableDisclosure>
        </>
      )}
      <p className="mt-3 text-sm text-ink-muted">
        Gray square: hurt now. Yellow diamond: repeat injuries. Red octagon: high risk.
      </p>
      {injury?.limitedHistory && (
        <p className="mt-2 text-sm text-ink-muted">
          Limited history. We have fewer than two seasons of injury reports for him.
        </p>
      )}
    </section>
  );
}
