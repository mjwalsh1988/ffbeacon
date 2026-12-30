"use client";

import { useId } from "react";
import { Users } from "lucide-react";
import { playoffWords } from "@/lib/faab/team-words";
import type { RivalRow } from "@/lib/faab/types";

/**
 * Who else wants him, by name.
 *
 * A real table, because this is tabular: four facts about each of several
 * teams, and a reader comparing budgets down a column is doing exactly what a
 * table is for. Team names are real names rather than "Team 4": the reader is
 * in this league and already knows who these people are, and an anonymised
 * table would be harder to act on without being any more private.
 *
 * Only the teams who would actually start him are listed. The rest are one
 * sentence underneath, because eleven rows saying "would not start him" is
 * not a list anybody reads. The two counts come from one definition in the
 * engine and always sum to the rivals checked, so the table and the sentence
 * under it describe the same league.
 *
 * NOTHING IS DROPPED ON A PHONE. The columns are short by design (a budget, a
 * style, a range) so all four fit at 400px with the team name wrapping, and no
 * cell is hidden at any breakpoint.
 */
export function RivalTable({
  rivals,
  notInterested,
  rivalsOut,
  rivalsUnsure,
  playerName,
}: {
  rivals: RivalRow[];
  notInterested: number;
  /** Teams out of a redraft league's playoffs, listed and counted nowhere here. */
  rivalsOut: number;
  /** One of the teams that is counted may be out too. */
  rivalsUnsure: boolean;
  playerName: string;
}) {
  const headingId = `${useId()}-rivals`;
  if (rivals.length === 0 && notInterested === 0) return null;
  const playoffsOnly = rivalsOut > 0;
  const left = playoffWords(rivalsUnsure);

  return (
    <section
      aria-labelledby={headingId}
      className="border-t border-line pt-6"
    >
      <h4
        id={headingId}
        className="ss-display flex items-center gap-2 text-[28px] text-ink"
      >
        <Users aria-hidden="true" className="h-5 w-5 shrink-0" />
        Who else wants him
      </h4>

      {rivals.length > 0 && (
        <div className="ss-scroll mt-3 overflow-x-auto">
          <table className="ss-table">
            <caption className="sr-only">
              Teams that would start {playerName}, and what they can spend.
            </caption>
            <thead>
              <tr>
                <th scope="col">Team</th>
                <th scope="col" className="text-right">
                  Budget left
                </th>
                <th scope="col">Bid style</th>
                <th scope="col" className="text-right">
                  Likely bid
                </th>
              </tr>
            </thead>
            <tbody>
              {rivals.map((rival) => (
                <tr key={rival.rosterId}>
                  <th scope="row" className="font-bold text-ink">
                    {rival.teamName}
                  </th>
                  <td className="ss-fig text-right text-ink-muted">
                    {rival.budget} FAAB
                  </td>
                  <td className="text-ink-muted">{rival.style}</td>
                  <td className="ss-fig text-right text-ink-muted">
                    {rival.likelyBid
                      ? `${rival.likelyBid.low} to ${rival.likelyBid.high}`
                      : "Not enough to price"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* One sentence, never two: with no rivals listed, "nobody else would
          start him" and "13 other teams would not" are the same fact said
          twice. */}
      {notInterested > 0 ? (
        <p className="mt-3 text-base leading-normal text-ink-muted">
          {rivals.length === 0
            ? playoffsOnly
              ? `Nobody else ${left.still} would start him.`
              : `Nobody else would start him. All ${notInterested} of the other teams already have someone better in that slot.`
            : `${notInterested} other team${notInterested === 1 ? "" : "s"}${playoffsOnly ? ` ${left.that}` : ""} would not start him.`}
        </p>
      ) : (
        rivals.length === 0 && (
          <p className="mt-3 text-base leading-normal text-ink-muted">
            Nobody else would start him.
          </p>
        )
      )}
    </section>
  );
}
