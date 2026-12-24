"use client";

import { useId } from "react";
import { TrendingUp } from "lucide-react";
import type { BidView } from "./bid-view";
import { teamWords } from "@/lib/faab/team-words";

/**
 * The measured impact, as figures rather than adjectives.
 *
 * A description list, so each figure is announced with the label that gives
 * it meaning. Nothing is drawn twice: the visible value is the spoken one,
 * and where a bare number would be ambiguous the missing words are sr-only
 * inside the same cell rather than a hidden twin beside it.
 */
export function ImpactGrid({ view }: { view: BidView }) {
  const headingId = `${useId()}-impact`;
  const m = view.marginal;
  if (!m) return null;

  const cells: Array<{ label: string; value: string; extra?: string }> = [
    {
      label: "Points a week",
      value: `+${m.netPointsPerWeek.toFixed(1)}`,
      extra:
        view.mode === "league"
          ? ` added to ${teamWords(view.ownTeam).your} starting lineup`
          : " over a replacement-level starter",
    },
  ];

  if (view.mode === "league") {
    cells.push({
      label: "Weeks he starts",
      value: `${m.weeksStarting} of ${m.weeksConsidered}`,
      extra: " remaining weeks",
    });
    if (m.expectedWinsAdded !== null) {
      cells.push({
        label: "Wins added",
        value: `+${m.expectedWinsAdded.toFixed(1)}`,
        extra: " expected wins",
      });
    }
    if (m.playoffOddsBefore !== null && m.playoffOddsAfter !== null) {
      cells.push({
        label: "Playoff odds",
        value: `${m.playoffOddsBefore.toFixed(0)}% to ${m.playoffOddsAfter.toFixed(0)}%`,
      });
    }
    if (m.titleOddsBefore !== null && m.titleOddsAfter !== null) {
      cells.push({
        label: "Title odds",
        value: `${m.titleOddsBefore.toFixed(0)}% to ${m.titleOddsAfter.toFixed(0)}%`,
      });
    }
  } else {
    cells.push({
      label: "Weeks left",
      value: String(m.weeksConsidered),
      extra: " regular season weeks",
    });
    if (view.replacement) {
      cells.push({
        label: "Replacement level",
        value: `${view.replacement.pointsPerWeek.toFixed(1)} a week`,
        extra: " from the last startable player at his position",
      });
      cells.push({
        label: "Startable at",
        value: `#${view.replacement.rank}`,
        extra: " at his position, across the whole league",
      });
    }
  }

  if (view.positionalWar) {
    cells.push({
      label: "Positional WAR",
      value: `${view.positionalWar.value.toFixed(2)}`,
      extra: ` wins over replacement at ${view.positionalWar.position} rank ${view.positionalWar.positionRank} in this league`,
    });
  }

  return (
    <section
      aria-labelledby={headingId}
      className="border-t border-line pt-6"
    >
      <h4
        id={headingId}
        className="ss-display flex items-center gap-2 text-[28px] text-ink"
      >
        <TrendingUp aria-hidden="true" className="h-5 w-5 shrink-0" />
        {view.mode === "league"
          ? `What he adds to ${view.ownTeam === false ? "this" : "your"} team`
          : "What he adds over replacement"}
      </h4>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
        {cells.map((cell) => (
          <div key={cell.label} className="border-t border-line pt-2">
            <dt className="ss-label text-ink-subtle">{cell.label}</dt>
            <dd className="ss-fig mt-1 text-xl font-bold text-ink">
              {cell.value}
              {cell.extra && <span className="sr-only">{cell.extra}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
