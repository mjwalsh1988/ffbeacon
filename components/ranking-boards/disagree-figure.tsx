import { ChartFigure } from "@/components/chart-kit";
import { DivergingBars } from "@/components/manager-pulse/charts";
import { ordinal, type Disagreement } from "@/lib/ranking-boards/compare";

/**
 * "Where you disagree most" (plan sections 13.6 and 13.7): up to five players
 * the reader has HIGHER than the ranking, drawn in purple to the right of the
 * center line, and up to five LOWER, in cyan to the left. Every number is also
 * a real text node beside its bar and in the table under the disclosure, so
 * nothing here is legible only as a shape.
 *
 * Shared by the finished run in Beacon Ranker and the public board page.
 */
export function DisagreeFigure({
  higher,
  lower,
  subject,
  owner,
  titleLevel = 3,
}: {
  higher: Disagreement[];
  lower: Disagreement[];
  subject: string;
  /** "You" in the builder, the owner's display name on a public board. */
  owner: string;
  titleLevel?: 3 | 4 | 5;
}) {
  if (higher.length === 0 && lower.length === 0) return null;
  const has = owner === "You" ? "You have" : `${owner} has`;
  const rows = [...higher, ...lower.slice().reverse()].map((d) => ({
    key: d.playerId,
    labelText: d.name,
    value: d.spots,
    display: d.spots > 0 ? `${d.spots} higher` : `${-d.spots} lower`,
  }));
  const top = higher[0] ?? null;
  const bottom = lower[0] ?? null;
  const parts: string[] = [];
  if (top) parts.push(`${top.name} is the biggest vote of confidence, ${top.spots} spots above ${subject}`);
  if (bottom) parts.push(`${bottom.name} the biggest fade, ${-bottom.spots} spots below`);
  const summary = `${has} ${higher.length} player${higher.length === 1 ? "" : "s"} higher than ${subject} and ${lower.length} lower in this chart. ${parts.join(", and ")}.`;

  return (
    <ChartFigure
      title={owner === "You" ? "Where you disagree most" : "Where this board disagrees most"}
      description={`Right of the line: ranked higher than ${subject} does. Left: lower.`}
      summary={summary}
      titleLevel={titleLevel}
      table={
        <table className="ss-table min-w-[20rem]">
          <caption className="sr-only">
            Biggest differences from {subject}, with both ranks
          </caption>
          <thead>
            <tr>
              <th scope="col">Player</th>
              <th scope="col">Board rank</th>
              <th scope="col">{subject} rank</th>
              <th scope="col">Difference</th>
            </tr>
          </thead>
          <tbody>
            {[...higher, ...lower].map((d) => (
              <tr key={d.playerId}>
                <th scope="row" className="font-bold text-ink">
                  {d.name}, {d.position}
                </th>
                <td className="ss-fig">{ordinal(d.readerRank)}</td>
                <td className="ss-fig">{ordinal(d.theirRank)}</td>
                <td className="ss-fig">
                  {d.spots > 0 ? `${d.spots} higher` : `${-d.spots} lower`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      <DivergingBars
        rows={rows}
        positiveClass="bg-violet"
        negativeClass="bg-lamp"
        labelWidthClass="sm:w-40"
      />
    </ChartFigure>
  );
}
