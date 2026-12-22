/**
 * What on the member home needs the reader first (CK-T430).
 *
 * Pure: no React, no reads, no clock. Everything comes from data the home has
 * already loaded: the Sleeper league objects and the stored team standings
 * (MemberLeagues), the stored kickoffs and the Draft job league ids. It asks
 * Sleeper for nothing and starts no sync.
 *
 * KINDS, most urgent first
 *   draft-live   Sleeper status "drafting". The same state as the row's tag.
 *   deadline     the trade deadline is seven days away or less, by the same
 *                resolveTradeDeadline the league page notice uses, so the week
 *                and the day count match. Soonest first.
 *   draft-soon   Sleeper status "pre_draft".
 *   unchecked    in season or in the playoffs with no entry at all in the
 *                stored standings. An entry with a null status is not listed.
 *
 * A FAILED STANDINGS READ
 *   Its empty map says nothing about any league, so with teamStatusesFailed no
 *   unchecked league is listed. An empty map from a read that answered means
 *   nothing is synced, and every league in play is listed.
 *
 * ONE ITEM PER LEAGUE, its most urgent. Ties go by league name, then id.
 *
 * A league where the reader's team was chopped has no item: there is nothing
 * for them to do in it.
 *
 * There is no lineup improvement kind: no lineup result is stored (CK-T401).
 */

import { draftRowHref } from "@/app/tools/league-pulse/draft-row-href";
import { leagueSectionHref } from "@/lib/league-links";
import { resolveLeagueOutcome } from "@/lib/league-season/phase";
import {
  deadlineCountdown,
  resolveTradeDeadline,
} from "@/lib/league-season/trade-deadline";

/** A deadline is listed when it is this many days away or fewer. */
export const ATTENTION_DEADLINE_DAYS = 7;

export type AttentionKind =
  | "draft-live"
  | "deadline"
  | "draft-soon"
  | "unchecked";

type ItemBase = {
  sleeperLeagueId: string;
  leagueName: string;
  /** One sentence: what needs the reader. */
  sentence: string;
  /** One supporting line under it. */
  detail: string;
};

/** An item whose action is a link, or for "unchecked" the Sync button. */
export type AttentionItem =
  | (ItemBase & {
      kind: Exclude<AttentionKind, "unchecked">;
      href: string;
      actionLabel: string;
    })
  | (ItemBase & { kind: "unchecked" });

export type AttentionLeague = {
  league_id: string;
  name: string;
  status: string;
  settings?: Record<string, number>;
};

export type AttentionInput = {
  leagues: readonly AttentionLeague[];
  /** Stored standings keyed by Sleeper league id (MemberLeagues.teamStatuses). */
  teamStatuses: Readonly<
    Record<string, { status: unknown; state?: { kind: string } | null } | undefined>
  >;
  /** True when the standings read failed (MemberLeagues.teamStatusesFailed). */
  teamStatusesFailed: boolean;
  /** The leagues whose Draft job is showing. */
  draftJobLeagueIds: readonly string[];
  /** The last kickoff of each week of the season the list is for. */
  kickoffs: ReadonlyMap<number, string>;
  /** The league jobs switch: the same Open links as the league rows. */
  phaseLinks: boolean;
  nowMs: number;
};

const RANK: Record<AttentionKind, number> = {
  "draft-live": 0,
  deadline: 1,
  "draft-soon": 2,
  unchecked: 3,
};

type Ranked = { item: AttentionItem; daysAway: number };

function itemFor(
  league: AttentionLeague,
  input: AttentionInput,
): Ranked | null {
  if (input.teamStatuses[league.league_id]?.state?.kind === "chopped") return null;

  const base = {
    sleeperLeagueId: league.league_id,
    leagueName: league.name || "Unnamed league",
  };

  if (league.status === "drafting" || league.status === "pre_draft") {
    const draftJob = input.draftJobLeagueIds.includes(league.league_id);
    const link = {
      href: draftRowHref(league, null, input.phaseLinks, draftJob),
      actionLabel:
        input.phaseLinks && draftJob
          ? "Open the draft room"
          : "Open the league",
    };
    const item: AttentionItem =
      league.status === "drafting"
        ? {
            ...base,
            ...link,
            kind: "draft-live",
            sentence: "The draft is live.",
            detail: "Sleeper lists this league as drafting now.",
          }
        : {
            ...base,
            ...link,
            kind: "draft-soon",
            sentence: "The draft has not started.",
            detail: "Sleeper lists this league as waiting to draft.",
          };
    return { item, daysAway: 0 };
  }

  const deadline = resolveTradeDeadline({
    // The status half of the league page's phase rule. A decided bracket only
    // exists after the deadline, so no rosters or bracket are needed here.
    phase: resolveLeagueOutcome({
      status: league.status,
      settings: league.settings,
      rosters: [],
    }).phase,
    // Only the "passed" state reads this, and that state is not listed.
    chopped: false,
    settings: league.settings,
    kickoffs: input.kickoffs,
    nowMs: input.nowMs,
  });
  if (
    deadline?.kind === "upcoming" &&
    deadline.daysAway <= ATTENTION_DEADLINE_DAYS
  ) {
    return {
      item: {
        ...base,
        kind: "deadline",
        sentence: `Trade deadline ${deadlineCountdown(deadline.daysAway)}.`,
        detail: `Trades close when the last game of week ${deadline.week} ends.`,
        href: leagueSectionHref(league.league_id, "trade-ideas", null),
        actionLabel: "Open Trade Builder",
      },
      daysAway: deadline.daysAway,
    };
  }

  const inPlay =
    league.status === "in_season" || league.status === "post_season";
  if (
    inPlay &&
    !input.teamStatusesFailed &&
    !input.teamStatuses[league.league_id]
  ) {
    return {
      item: {
        ...base,
        kind: "unchecked",
        sentence: "Not checked yet.",
        detail:
          "FF Beacon has no stored standing for your team here. Sync to calculate it.",
      },
      daysAway: 0,
    };
  }

  return null;
}

/** The items, most urgent first. Empty when nothing needs the reader. */
export function buildAttentionItems(input: AttentionInput): AttentionItem[] {
  const ranked: Ranked[] = [];
  for (const league of input.leagues) {
    const entry = itemFor(league, input);
    if (entry) ranked.push(entry);
  }
  ranked.sort(
    (a, b) =>
      RANK[a.item.kind] - RANK[b.item.kind] ||
      a.daysAway - b.daysAway ||
      a.item.leagueName.localeCompare(b.item.leagueName, "en-US") ||
      a.item.sleeperLeagueId.localeCompare(b.item.sleeperLeagueId),
  );
  return ranked.map((entry) => entry.item);
}
