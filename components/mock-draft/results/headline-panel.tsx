"use client";

import Link from "next/link";
import type { Route } from "next";
import type { ReactNode } from "react";
import { GradeLetter } from "@/components/draft-grading/grade-letter";
import { GradeReview } from "@/components/draft-grading/grade-review";
import { PositionChip } from "@/components/position-chip";
import { PlayerAvatar } from "@/components/season-pulse/bits";
import { shownScore } from "@/lib/draft-grading/scale";
import { placeOf } from "@/lib/mock-draft/grade-words";
import type { DraftPosition } from "@/lib/on-the-clock/board-types";
import { PlaceBlocks } from "../visuals/place-blocks";
import { ScoreGauge } from "../visuals/score-gauge";
import { StealTag } from "../visuals/steal-tag";
import { stampIn, useFirstView } from "../visuals/use-first-view";

/**
 * One team's draft at a glance, on violet (design spec 3, P8 and P25): the grade, the
 * place and the three best picks. The results page and the public card both open with it.
 */

export interface HeadlinePick {
  playerId: string;
  name: string;
  position: string;
  nflTeam: string | null;
  sleeperId: string | null;
  /** The player page. Null when it is not known. */
  href: string | null;
  /** "10.01" */
  pick: string;
  /** "Ranked 44th, taken 121st" */
  facts: string;
  steal: { places: number; times: number; big: boolean } | null;
}

export interface HeadlinePanelProps {
  headingId: string;
  title: string;
  /** Whose draft it is, when the title does not say. */
  teamName?: string;
  /** The letter on today's scale, with its score and place. Null with no grade. */
  letter: string | null;
  score: number | null;
  rank: number | null;
  /** Another team has the same score. */
  tied?: boolean;
  teams: number;
  /** Said in place of the grade when there is none. */
  noGrade: string;
  review?: string | null;
  best: readonly HeadlinePick[];
  /** Names this panel for the browser tab, so the grade lands once. */
  stampKey: string;
  /** A line or a link under the rest. */
  children?: ReactNode;
}

function BestPick({ pick }: { pick: HeadlinePick }) {
  return (
    <li className="flex min-w-0 items-center gap-3 border-t border-line py-3">
      <PlayerAvatar
        position={pick.position as DraftPosition}
        sleeperId={pick.sleeperId}
        team={pick.nflTeam}
        size={72}
      />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2">
          {pick.href ? (
            <Link
              href={pick.href as Route}
              className="inline-flex min-h-11 min-w-11 items-center text-lg font-bold text-ink underline decoration-1 underline-offset-4 hover:no-underline"
            >
              {pick.name}
            </Link>
          ) : (
            <span className="text-lg font-bold text-ink">{pick.name}</span>
          )}{" "}
          <PositionChip position={pick.position} />
        </div>
        <p className="text-sm text-ink">{`Pick ${pick.pick}. ${pick.facts}.`}</p>
        {pick.steal && (
          <p className="mt-1.5">
            <StealTag {...pick.steal} />
          </p>
        )}
      </div>
    </li>
  );
}

export function HeadlinePanel({
  headingId,
  title,
  teamName,
  letter,
  score,
  rank,
  tied = false,
  teams,
  noGrade,
  review,
  best,
  stampKey,
  children,
}: HeadlinePanelProps) {
  const stamp = useFirstView<HTMLSpanElement>(stampKey, stampIn);
  const graded = letter !== null && score !== null && rank !== null;
  return (
    <section aria-labelledby={headingId} className="ss-row-mine p-5 sm:p-8">
      <h2 id={headingId} className="ss-display text-[32px] text-ink sm:text-[40px]">
        {title}
      </h2>
      {teamName && <p className="mt-1 break-words text-lg font-bold text-ink">{teamName}</p>}
      <div className="mt-4 grid items-start gap-x-10 gap-y-6 lg:grid-cols-2">
        <div className="min-w-0">
          {graded ? (
            <>
              <p className="ss-display text-[128px] !leading-[0.9] text-lamp sm:text-[200px]">
                <span className="sr-only">Grade </span>
                <span ref={stamp} className="inline-block origin-left">
                  <GradeLetter letter={letter} />
                </span>
              </p>
              <p className="mt-4 text-2xl font-bold text-ink">{`${placeOf(rank, teams, tied)} teams`}</p>
              <PlaceBlocks place={rank} teams={teams} className="mt-2" />
              <p className="mt-5 text-ink">
                <span className="ss-fig font-bold">{shownScore(score)}</span>
                {" out of 100. An average team scores about 50 to 60."}
              </p>
              <ScoreGauge score={score} lamp className="mt-2" />
            </>
          ) : (
            <p className="text-lg text-ink">{noGrade}</p>
          )}
        </div>
        {best.length > 0 && (
          <div className="min-w-0">
            <h3 className="ss-display text-2xl text-ink">Best picks</h3>
            <ul role="list" className="mt-2">
              {best.map((pick) => (
                <BestPick key={pick.playerId} pick={pick} />
              ))}
            </ul>
          </div>
        )}
      </div>
      {review && (
        <p className="mt-6 max-w-3xl border-t border-line pt-4 leading-relaxed text-ink">
          <GradeReview review={review} />
        </p>
      )}
      {children}
    </section>
  );
}
