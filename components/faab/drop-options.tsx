"use client";

import { useId } from "react";
import { Info, UserMinus } from "lucide-react";
import type { DropCandidate } from "@/lib/faab/types";
import { teamWords } from "@/lib/faab/team-words";

/**
 * Who you could drop, as a shortlist rather than an instruction.
 *
 * The model ranks by projected lineup points and market value. Both are real,
 * and neither can see the reasons a reader keeps somebody: a handcuff whose
 * stock jumped the day the starter ahead of him went down, a rookie they are
 * high on, a piece of a trade already in motion. So this names a few players
 * and says plainly that the last call is theirs.
 *
 * Every figure a wide screen shows is present on a phone. The row stacks
 * rather than dropping the cost, and the cost is one sentence rather than a
 * number drawn for the eye with a hidden twin drawn for the ear.
 */
export function DropOptions({
  options,
  note,
  weeksConsidered,
  ownTeam,
}: {
  options: DropCandidate[];
  note: string | null;
  weeksConsidered: number;
  /** False when the team belongs to an account the reader looked up. */
  ownTeam?: boolean;
}) {
  const w = teamWords(ownTeam);
  // Both a league answer and a manual answer can be on screen at once, so the
  // heading id has to be unique per instance or the second section points its
  // label at the first section's heading.
  const headingId = `${useId()}-drop`;

  return (
    <section
      aria-labelledby={headingId}
      className="border-t border-line pt-6"
    >
      <h4
        id={headingId}
        className="ss-display flex items-center gap-2 text-[28px] text-ink"
      >
        <UserMinus aria-hidden="true" className="h-5 w-5 shrink-0" />
        Who {w.you} could drop
      </h4>

      {options.length > 0 ? (
        <>
          <p className="mt-3 text-base leading-normal text-ink-muted">
            {w.Your} roster is full, so somebody has to go.{" "}
            {options.length === 1
              ? `Only one player here looks spare. Everyone else is in ${w.your} lineup or worth more than this claim.`
              : `${w.Your} lineup would miss these least over the next ${weeksConsidered} week${weeksConsidered === 1 ? "" : "s"}, cheapest first.`}
          </p>

          <ul role="list" className="mt-3">
            {options.map((option, index) => (
              <li
                key={option.playerId}
                className="border-b border-line py-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-base font-bold text-ink">
                      {option.name}
                      <span className="ss-tag">
                        {[option.position, option.team].filter(Boolean).join(" ") ||
                          "Bench"}
                      </span>
                      {option.injuryStatus && (
                        <span className="ss-tag ss-tag-flare">
                          {option.injuryStatus}
                        </span>
                      )}
                      {index === 0 && (
                        <span className="ss-tag ss-tag-lamp">
                          Used for the figures above
                        </span>
                      )}
                    </p>
                    {option.note && (
                      <p className="mt-1 text-base leading-normal text-ink-muted">
                        {option.note}
                      </p>
                    )}
                  </div>

                  <p className="ss-fig shrink-0 text-right text-sm text-ink-subtle">
                    {option.pointsPerWeek <= 0.05
                      ? "Free to cut"
                      : `Costs ${option.pointsPerWeek.toFixed(1)} points a week`}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {note && <p className="mt-3 text-base leading-normal text-ink-muted">{note}</p>}

      {/* The caveat is part of the answer, not a disclaimer bolted to the end
          of it, so it sits inside the same section and is read out with the list. */}
      <p className="mt-3 flex items-start gap-2 text-base leading-normal text-ink-muted">
        <Info aria-hidden="true" className="mt-1 h-4 w-4 shrink-0" />
        <span>
          A shortlist, not advice. We only see projected points and market value,
          so we miss what you know: a backup who just became the starter, a rookie
          you like, a name someone has asked you about in a trade. Check before you
          cut.
        </span>
      </p>
    </section>
  );
}
