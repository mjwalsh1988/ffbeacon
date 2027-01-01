"use client";

import { useId, type ReactNode } from "react";
import { previewLineup } from "@/lib/mock-draft/lineup-preview";
import type { PoolViewRow } from "@/lib/mock-draft/orderings";
import { stackFor } from "@/lib/mock-draft/stacks";
import type { LineupSlots, PlayerEntry, RoomPick } from "@/lib/mock-draft/types";
import {
  ageWords,
  beatRateStat,
  finishStat,
  pointsPerGameStat,
  rookiePickName,
  rookieRankWords,
  type StatValue,
} from "@/lib/mock-draft/stat-words";
import { NO_MARKET_VALUE, adpStat } from "@/lib/mock-draft/stat-words";
import type { TeamRoster } from "@/lib/mock-draft/roster";
import type { DraftPosition } from "@/lib/on-the-clock/board-types";
import { positionNoun } from "@/lib/site";
import { InjuryFlag } from "../injury-flag";
import {
  DraftButton,
  EntryPhoto,
  EntryTag,
  NflLine,
  PlayerNameButton,
  QueueButton,
} from "../player-parts";
import { BeatLine } from "../visuals/beat-line";
import { ValueTrendLine } from "../visuals/value-trend";
import { canDraft, type DraftTurn } from "./reason-line";
import { StackLine } from "./stack-line";

/** Best available: the first entry of the member's own order (design spec 6.2). */

/** What the card says about his price beside the players left. */
export interface SpotlightMarket {
  sourceName: string;
  /** The highest value among the players left. */
  top: number;
  /** How much less the next best at his position is worth. Null with none, or no value. */
  gap: number | null;
}

/** "Next best receiver: 1,240 less." */
function gapWords(position: DraftPosition, gap: number): string {
  const size = Math.abs(Math.round(gap));
  const words = size === 0 ? "worth the same" : `${size.toLocaleString("en-US")} ${gap > 0 ? "less" : "more"}`;
  return `Next best ${positionNoun(position, "singular", "short")}: ${words}.`;
}

/** Why this player helps, first that fits. */
export function spotlightReason(
  position: DraftPosition,
  open: TeamRoster["open"],
  /** previewLineup's words when he would start with no open spot for him. */
  starts?: string | null,
): string {
  if (open[position] > 0)
    return `Fills your open ${positionNoun(position)} spot.`;
  if (position === "RB" || position === "WR" || position === "TE") {
    if (open.FLEX > 0) return "Fits your open flex spot.";
  }
  if (position !== "K" && position !== "DEF" && open.SUPER_FLEX > 0) {
    return "Fits your open superflex spot.";
  }
  if (starts) return starts;
  return `Adds depth. Your starters at ${positionNoun(position)} are set.`;
}

export function SpotlightCard({
  title = "Best available",
  row,
  open,
  mine,
  lineup,
  statSeason,
  market,
  turn,
  reasonId,
  onBlocked,
  draftingEntryId,
  queued,
  canQueue,
  onDraft,
  onToggleQueue,
  note = null,
}: {
  /** "First on your list" when the order says nothing about who is best. */
  title?: string;
  row: PoolViewRow;
  /** The reader's open spots. Null for a watcher or when picking for another team. */
  open: TeamRoster["open"] | null;
  /** The reader's own picks, for who he pairs with. Left out when open is null. */
  mine?: readonly RoomPick[];
  /** The room's starting spots, for whether he would start. */
  lineup?: LineupSlots;
  statSeason: number | null;
  /** Left out where there is no list to compare him with. */
  market?: SpotlightMarket;
  turn: DraftTurn;
  reasonId: string;
  onBlocked: () => void;
  draftingEntryId: string | null;
  queued: boolean;
  canQueue: boolean;
  onDraft: (row: PoolViewRow) => void;
  onToggleQueue: (row: PoolViewRow) => void;
  /** A line by the buttons, in space kept for it. */
  note?: string | null;
}) {
  const headingId = useId();
  const { entry } = row;
  const player = entry.kind === "player" ? entry : null;
  const name = entry.kind === "player" ? entry.name : rookiePickName(entry);
  const age = player ? ageWords(player.ageDecimal) : null;
  const preview = player && mine && lineup ? previewLineup(lineup, mine, player) : null;
  const reason =
    entry.kind === "player"
      ? open && spotlightReason(entry.position, open, preview && preview.index !== null ? preview.words : null)
      : `${rookieRankWords(row.approxPlace)}. A pick in the ${entry.classYear} rookie draft.`;

  return (
    <section
      aria-labelledby={headingId}
      className="band flex flex-wrap content-between items-center gap-x-6 gap-y-4 p-5 sm:p-6 xl:grid xl:grid-cols-[auto_minmax(0,1fr)_minmax(240px,300px)]"
    >
      <span className="inline-flex shrink-0 [&>*]:!h-24 [&>*]:!w-24 sm:[&>*]:!h-[132px] sm:[&>*]:!w-[132px]">
        <EntryPhoto entry={entry} size={132} />
      </span>
      {/* On a phone the name is beside the photo and the rest has the whole width, each at a
          height that fits nearly every player, so the list under the card stays still. */}
      <div className="contents sm:block sm:min-w-0 sm:flex-1">
        <div className="min-h-[100px] min-w-0 flex-1 space-y-1 sm:min-h-0">
          <h3 id={headingId} className="ss-kicker">
            {title}
          </h3>
          <p>
            <PlayerNameButton
              entry={entry}
              rowId={row.key}
              className="ss-display text-[26px] sm:text-[34px]"
            />
          </p>
        </div>
        <div className="min-h-[98px] w-full space-y-1 sm:mt-1 sm:min-h-0">
          {player && (
            <div className="flex flex-wrap items-center gap-x-3 text-sm text-ink-muted">
              <EntryTag entry={player} />
              <InjuryFlag name={name} injury={player.injury} rowId={row.key} />
              <NflLine code={player.nflTeam} position={player.position} long />
              {age && <span>{age}</span>}
            </div>
          )}
          {reason && <p className="text-sm text-ink-muted">{reason}</p>}
          {player && mine && <StackLine stack={stackFor(player, mine)} />}
        </div>
      </div>
      {player && market && <Market entry={player} market={market} />}
      {player && (
        <dl className="grid min-h-28 w-full grid-cols-3 gap-3 border-t border-line-soft pt-4 sm:min-h-0 xl:col-span-3">
          <Figure
            label={statSeason === null ? "Finish" : `${statSeason} finish`}
            value={finishStat(player.stats, player.position)}
          />
          <Figure
            label="Points per game"
            value={pointsPerGameStat(player.stats)}
          />
          <Figure label="Beats projection" short="Beat rate" value={beatRateStat(player.stats)}>
            <BeatLine weekly={player.stats?.weekly} size="card" className="max-w-full" />
          </Figure>
        </dl>
      )}
      {turn.kind !== "watching" && (
        <div className="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap xl:col-span-3 xl:flex-nowrap">
          <DraftButton
            name={name}
            word={turn.kind === "acting" ? "Choose" : "Draft"}
            visibleName
            allowed={canDraft(turn)}
            busy={draftingEntryId === entry.entryId}
            reasonId={reasonId}
            onBlocked={onBlocked}
            onPress={() => onDraft(row)}
            rowId={row.key}
            className="w-full sm:w-auto"
          />
          {canQueue && (
            <QueueButton
              name={name}
              queued={queued}
              onToggle={() => onToggleQueue(row)}
              rowId={row.key}
              className="w-full sm:w-auto"
            />
          )}
          {/* Always there for a team, so the line comes and goes without moving the list. */}
          {canQueue && (
            <div
              data-note-space=""
              className="min-h-[47px] min-w-0 sm:min-h-6 sm:basis-full xl:min-h-0 xl:basis-0 xl:flex-1 xl:self-center"
            >
              {note && <p className="border-l-4 border-lamp pl-3 text-sm text-ink">{note}</p>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** His value as the top rung, the next best at his position under it, and his ADP. */
function Market({ entry, market }: { entry: PlayerEntry; market: SpotlightMarket }) {
  const { value, position } = entry;
  const adp = adpStat(entry.adp);
  const rungs =
    value === null ? [] : market.gap === null ? [value] : [value, value - market.gap];
  return (
    <div className="w-full border-t border-line-soft pt-4 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
      <dl className="grid grid-cols-2 gap-3">
        <Figure
          label={`${market.sourceName} value`}
          value={value === null ? { words: NO_MARKET_VALUE } : { figure: Math.round(value).toLocaleString("en-US") }}
        />
        <Figure label="ADP" value={adp} />
      </dl>
      <ValueTrendLine trend={entry.trend30} className="mt-2" />
      {rungs.length > 0 && (
        <span aria-hidden="true" className="mt-3 block space-y-1">
          {rungs.map((rung, index) => (
            <span key={index} className="block h-3 border-l border-line">
              <span
                className={`block h-full ${index === 0 ? "bg-lamp" : "border border-l-0 border-line bg-wash"}`}
                style={{ width: `${market.top > 0 ? Math.min(100, (rung / market.top) * 100).toFixed(1) : 0}%` }}
              />
            </span>
          ))}
        </span>
      )}
      {market.gap !== null && <p className="mt-2 text-sm text-ink-muted">{gapWords(position, market.gap)}</p>}
    </div>
  );
}

function Figure({
  label,
  short,
  value,
  children,
}: {
  label: string;
  /** Used on a phone, where the label would wrap. */
  short?: string;
  value: StatValue;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-1.5">
      <dt className="ss-label text-ink-subtle">
        {short ? (
          <>
            <span className="sm:hidden">{short}</span>
            <span className="hidden sm:inline">{label}</span>
          </>
        ) : (
          label
        )}
      </dt>
      {"figure" in value ? (
        <dd className="ss-display flex flex-wrap items-center gap-x-4 gap-y-1 text-3xl text-ink sm:text-[44px]">
          {value.figure}
          {children}
        </dd>
      ) : (
        <dd className="font-sans text-base font-semibold normal-case text-ink">
          {value.words}
        </dd>
      )}
    </div>
  );
}
