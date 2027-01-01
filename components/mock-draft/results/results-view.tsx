"use client";

import Link from "next/link";
import type { Route } from "next";
import { useId } from "react";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { CopyLinkButton } from "@/components/copy-link-button";
import { CopyTextButton } from "@/components/copy-text-button";
import { formatEasternLongDate } from "@/lib/datetime";
import { ordinal } from "@/lib/league-team-status";
import type { LineupRank, StoredAward, StoredSteal } from "@/lib/mock-draft/draft-results";
import { isTied, teamReview } from "@/lib/mock-draft/grade-words";
import { marksOfSteals } from "@/lib/mock-draft/pick-marks";
import { placesPast, teamBestPicks, timesMark } from "@/lib/mock-draft/pick-value";
import { gradeText } from "@/lib/draft-grading/scale";
import type { DraftOrderType, LineupSlots, PoolEntry, RoomPick, Seat } from "@/lib/mock-draft/types";
import type { DraftGrade } from "@/lib/on-the-clock/draft-grade";
import { playersById, rookieNumbers, shortPickNumber } from "../board/board-helpers";
import { useArrivalFocus, wantArrivalFocus } from "../arrival-focus";
import { BoardView } from "../board/board-view";
import { ShareCardControl, type ShareCardControlProps } from "../share/share-card-control";
import { TeamsView } from "../teams/teams-view";
import { AwardsPanel } from "./awards-panel";
import { GradeList } from "./grade-list";
import { HeadlinePanel, type HeadlinePick } from "./headline-panel";
import { LineupChart } from "./lineup-chart";
import { seatName } from "./seat-name";
import { Strengths } from "./strengths";
import { ValueChart } from "./value-chart";

/**
 * The finished draft (design spec section 14, order from design spec 3). The board and teams come from the
 * saved picks. The grades and lineups were stored when the draft ended, because
 * they need the player pool, which is deleted then. Every prop is plain data, so a
 * server page can render this.
 */

export interface FinishedResults {
  finished: true;
  code: string;
  roomName: string;
  rounds: number;
  order: DraftOrderType;
  lineup: LineupSlots;
  /** The format in words, such as "Superflex, TE premium". */
  formatName: string;
  /** The value source's display name. Null when none was stored. */
  sourceName: string | null;
  /** ISO time the last pick was made. */
  finishedAt: string | null;
  seats: readonly Seat[];
  picks: readonly RoomPick[];
  /** Built by the page from the saved player ids, for photos. May be empty. */
  entries: readonly PoolEntry[];
  /** The reader's seat. Null with no team. */
  mySeat: number | null;
  /** rosterId is the seat number. Null when the draft could not be graded. */
  grades: readonly DraftGrade[] | null;
  /** Null when there are no projections. */
  lineups: readonly LineupRank[] | null;
  /** Null when they could not be worked out. */
  awards: readonly StoredAward[] | null;
  /** The best first. Null only when the results could not be loaded. */
  steals: readonly StoredSteal[] | null;
  /** True when the grades and lineups could not be loaded. */
  gradesFailed?: boolean;
  /** True while draft grades are switched off. Not a failure. */
  gradesOff?: boolean;
  /** The reader's public draft card. Null while it is off. */
  share: ShareCardControlProps["initial"];
  /** Player slug by players.id, where one is known. */
  playerSlugs: Readonly<Record<string, string>>;
  /** Opens setup filled with this draft's settings. Null for a watcher, who would get an empty form. */
  runAgainHref: string | null;
  /** The id of the chat heading on the page. Left out when the room has no chat. */
  chatId?: string;
  /** The full address of this page, for the copied text. */
  pageUrl: string;
}

/** The look of CopyTextButton, which takes no class, so the two buttons match. */
const COPY_BUTTON_LOOK =
  "inline-flex min-h-11 items-center justify-center gap-2 border border-line px-4 text-sm font-semibold text-ink hover:bg-wash";

export type ResultsViewProps =
  | FinishedResults
  | { finished: false; roomName: string; roomHref: string };

/** A team's three best picks, as the headline panel shows them. */
function headlinePicks(
  { seats, picks, entries, steals }: FinishedResults,
  seatNo: number,
  playerHref: (playerId: string) => string | null,
): HeadlinePick[] {
  const players = playersById(entries);
  const mine = (steals ?? []).filter((steal) => steal.seat === seatNo);
  return teamBestPicks(picks, steals, seatNo).map(({ playerId, pick, found }) => {
    const steal = mine.find((one) => one.playerId === playerId);
    return {
      playerId,
      name: pick.name,
      position: pick.position,
      nflTeam: pick.nflTeam,
      sleeperId: players.get(pick.entryId)?.sleeperId ?? null,
      href: playerHref(playerId),
      pick: shortPickNumber(pick.pickNo, seats.length),
      facts: `Ranked ${ordinal(found.rank)}, taken ${ordinal(found.place)}`,
      steal: steal ? { places: placesPast(steal), times: timesMark(steal), big: steal.big } : null,
    };
  });
}

/** The draft as plain lines, team by team. */
export function resultsText(results: FinishedResults): string {
  const { roomName, formatName, rounds, seats, picks, grades, pageUrl } = results;
  const teams = seats.length;
  const rookies = rookieNumbers(picks, teams);
  const noGrade = results.gradesFailed ? "grade did not load" : "not graded";
  const lines = [roomName, `${formatName}, ${teams} teams, ${rounds} rounds`];
  for (const seat of [...seats].sort((a, b) => a.seat - b.seat)) {
    const letter = grades?.find((grade) => grade.rosterId === seat.seat)?.letter;
    lines.push("", `${seatName(seat, seat.seat)} (${letter ? gradeText(letter) : noGrade})`);
    for (const pick of picks
      .filter((p) => p.seat === seat.seat)
      .sort((a, b) => a.pickNo - b.pickNo)) {
      const what =
        pick.kind === "player"
          ? `${pick.name}, ${pick.position}, ${pick.nflTeam ?? "Free agent"}`
          : `${pick.classYear} Rookie Pick ${rookies.get(pick.pickNo) ?? ""}`.trim();
      lines.push(`${shortPickNumber(pick.pickNo, teams)} ${what}${pick.changed ? " (changed)" : ""}`);
    }
  }
  lines.push("", pageUrl);
  return lines.join("\n");
}

export function ResultsView(props: ResultsViewProps) {
  const id = useId();
  useArrivalFocus();
  if (!props.finished) {
    return (
      <PageMasthead
        eyebrow="Mock draft results"
        title={props.roomName}
        description="This draft is still going."
        actions={
          <Link href={props.roomHref as Route} className="ss-btn ss-btn-lamp">
            Open the room
          </Link>
        }
      />
    );
  }

  const { code, seats, picks, entries, mySeat, grades, rounds, playerSlugs } = props;
  const teams = seats.length;
  const gradesId = `${id}-grades`;
  const playerHref = (playerId: string) =>
    Object.hasOwn(playerSlugs, playerId) ? `/players/${playerSlugs[playerId]}` : null;
  const mine = mySeat === null ? undefined : seats.find((seat) => seat.seat === mySeat);
  const winner = grades?.find((grade) => grade.rank === 1);
  // A watcher sees the best draft of the room in place of their own.
  const focusSeat = mine?.seat ?? winner?.rosterId ?? null;
  const focusGrade = grades?.find((grade) => grade.rosterId === focusSeat);
  const noProjections = !props.gradesFailed && !props.lineups?.some((row) => row.points !== null);
  const path = `/mock-draft/${code}/results`;
  const finished = props.finishedAt ? ` Finished ${formatEasternLongDate(props.finishedAt)}.` : "";
  const source = props.sourceName ? ` Values from ${props.sourceName}.` : "";

  return (
    <div className="space-y-12">
      <PageMasthead
        eyebrow="Mock draft results"
        title={props.roomName}
        description={`${teams} teams, ${rounds} rounds, ${props.formatName}.${finished}${source}`}
        actions={
          <>
            {props.runAgainHref !== null && (
              <Link href={props.runAgainHref as Route} className="ss-btn ss-btn-lamp" onClick={wantArrivalFocus}>
                Run it again
              </Link>
            )}
            <CopyTextButton
              text={resultsText(props)}
              label="Copy results"
              noun="Results"
              ariaLabel="Copy results: the draft as plain text"
            />
            {props.chatId && (
              <a href={`#${props.chatId}`} className={COPY_BUTTON_LOOK}>
                Go to chat
              </a>
            )}
          </>
        }
      />

      {focusSeat !== null && (
        <HeadlinePanel
          headingId={`${id}-headline`}
          title={mine ? "Your draft" : "Best draft"}
          teamName={mine ? undefined : seatName(seats.find((seat) => seat.seat === focusSeat), focusSeat)}
          letter={focusGrade?.letter ?? null}
          score={focusGrade?.score ?? null}
          rank={focusGrade?.rank ?? null}
          teams={teams}
          noGrade={
            props.gradesOff
              ? "Draft grades are switched off right now."
              : props.gradesFailed
                ? "Grades could not be loaded. Refresh the page to try again."
                : "Grades are not available for this draft."
          }
          tied={focusGrade !== undefined && isTied(focusGrade, grades ?? [])}
          review={focusGrade && teamReview(focusGrade, picks, props.steals, true)}
          best={headlinePicks(props, focusSeat, playerHref)}
          stampKey={`md-grade-seen:${code}`}
        >
          {focusGrade && (
            <a
              href={`#${gradesId}`}
              className="mt-2 inline-flex min-h-11 items-center font-bold text-ink underline underline-offset-4"
            >
              What the grade means
            </a>
          )}
        </HeadlinePanel>
      )}

      <AwardsPanel
        code={code}
        awards={props.awards}
        steals={props.steals}
        seats={seats}
        picks={picks}
        entries={entries}
        mySeat={mySeat}
        playerHref={playerHref}
      />

      <ValueChart
        seats={seats}
        picks={picks}
        steals={props.steals}
        mySeat={mySeat}
        startSeat={focusSeat ?? seats[0]?.seat ?? 1}
        sourceName={props.sourceName}
        playerHref={playerHref}
      />

      <Strengths
        seats={seats}
        picks={picks}
        lineup={props.lineup}
        mySeat={mySeat}
        focusSeat={focusSeat}
        sourceName={props.sourceName}
      />

      <GradeList
        grades={grades}
        seats={seats}
        picks={picks}
        steals={props.steals}
        sourceName={props.sourceName}
        playerHref={playerHref}
        mySeat={mySeat}
        noProjections={noProjections}
        headingId={gradesId}
        failed={props.gradesFailed}
        off={props.gradesOff}
      />

      {!noProjections && (
        <LineupChart lineups={props.lineups} seats={seats} failed={props.gradesFailed} mySeat={mySeat} />
      )}

      <BoardView
        seats={seats}
        rounds={rounds}
        order={props.order}
        picks={picks}
        entries={entries}
        mySeat={mySeat}
        onClockPickNo={null}
        latestPickNo={null}
        playerHref={playerHref}
        marks={props.steals ? marksOfSteals(props.steals) : undefined}
        marksStored
      />

      <TeamsView
        seats={seats}
        lineup={props.lineup}
        picks={picks}
        entries={entries}
        mySeat={mySeat}
        playerHref={playerHref}
        gradeLetters={Object.fromEntries((grades ?? []).map((grade) => [grade.rosterId, grade.letter]))}
      />

      {mine ? (
        <ShareCardControl
          code={code}
          defaultName={mine.teamName ?? `Team ${mine.seat}`}
          initial={props.share}
          imageHref={`${path}/image?seat=${mine.seat}`}
          imageDescription={`${mine.teamName ?? `Team ${mine.seat}`}'s mock draft grade and starters.`}
          graded={focusGrade !== undefined}
          projected={props.lineups?.some((row) => row.seat === mine.seat && row.points !== null) ?? false}
        />
      ) : (
        <section aria-labelledby={`${id}-share`} className="ss-section">
          <h2 id={`${id}-share`} className="ss-display text-[32px] text-ink">
            Share
          </h2>
          <div className="mt-3 flex flex-wrap gap-3">
            <CopyLinkButton
              href={path}
              noun="Results link"
              label="Copy page link"
              ariaLabel="Copy page link: a web address for these draft results"
            />
          </div>
        </section>
      )}
    </div>
  );
}
