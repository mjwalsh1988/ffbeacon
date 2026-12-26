import "server-only";
import { isDefender } from "@/lib/site";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { projectPlayerWeek, reliabilityMultiplier } from "@/lib/power-pulse/project";
import type { LineupCandidate } from "@/lib/power-pulse/lineup";
import { pulseEligibility, startingSlots } from "@/lib/power-pulse/lineup";
import { winProbability } from "@/lib/power-pulse/math";
import { leagueSimOptions } from "@/lib/power-pulse/simulate";
import {
  simulateWithReplacements,
  whatIfRosters,
  type WeeklyDistribution,
} from "@/lib/power-pulse/what-if";
import { gradeAssetPairsWithReport } from "@/lib/trade-finder-grade";
import {
  inferStrategy,
  readTradeStrategy,
  strategyLabel,
  type SuggestionAsset,
} from "@/lib/trade-finder/types";
import { lineupChange } from "@/lib/trade-finder/rank";
import { lineupTotal } from "@/lib/trade-finder/profile";
import type { AssetRef } from "@/lib/trade-finder/packages";
import { survivalDeltaFor } from "@/lib/trade-finder/pulse";
import { lastLeagueWeek, regularSeasonOver } from "@/lib/power-pulse/simulate";
import { consolidatedTotals } from "@/lib/trade-finder/value-margin";
import { loadSignalCheckSettings } from "@/lib/signal-check/settings";
import { DEFAULT_TRADE_QUALITY_CONFIG } from "@/lib/trade-quality";
// A pure label map, imported across features on purpose: `SUPER_FLEX` and
// `WRRB_FLEX` are Sleeper's tokens, not words, and there is one place in this
// codebase that turns them into something a person would say.
import { slotLabel } from "@/lib/league-schedule/slots";
import { computeRosterSwap } from "./roster-swap";
import { buildTradeCaveats, buildTradeReasons } from "./reasons";
import { loadTradeImpactWorld, type TradeImpactWorld } from "./load";
import {
  loadTradeFinderLeague,
  type RosterIdentity,
  type TradeFinderLeague,
} from "@/lib/trade-finder-data";
import { MAX_BUILD_ASSETS_PER_SIDE } from "./proposal-url";
import {
  isPriced,
  type BuildAsset,
  type ImpactGaps,
  type ResolvedAsset,
  type TeamImpact,
  type TradeImpact,
  type TradeProposal,
  type WeekImpact,
} from "./types";

/**
 * Evaluate one trade, end to end.
 *
 * The order of operations is the argument:
 *
 *   1. Load the league once (lib/trade-impact/load.ts).
 *   2. RE-DERIVE who owns what. The caller said "player X from roster 4"; this
 *      checks the roster. See below, it is the security-relevant step.
 *   3. Project both teams' rosters for every remaining week, on exactly the
 *      terms Power Pulse uses, and rebuild each optimal lineup with the trade
 *      applied.
 *   4. Run the season simulation twice, once on each set of distributions.
 *   5. Price both sides on trade value, which is a different question with a
 *      different answer, and say both.
 *   6. Ask Signal Check what it thinks, as a second opinion that decides nothing.
 *   7. Turn the figures into sentences. Nothing is invented at that step.
 *
 * OWNERSHIP IS RE-DERIVED, NEVER TRUSTED
 *   The proposal arrives from a client, or out of a URL somebody pasted. If it
 *   were believed, a forged input would produce a confident, fully reasoned
 *   evaluation of a trade that cannot happen: the wrong player on the wrong
 *   roster, priced and simulated and explained. That reads as a correctness bug
 *   and behaves as a security one, because the numbers are what a reader acts
 *   on. So every incoming asset must be on the counterparty's roster and every
 *   outgoing asset on the reader's, checked against what the database says.
 *
 * VALIDATION HAPPENS BEFORE THE RATE-LIMIT SLOT IS CLAIMED
 *   Callers run `validateProposal` first, then claim, then call `evaluateTrade`.
 *   A stale link must not burn a reader's budget, and a flood of garbage must
 *   gain an attacker nothing. The split lives in the callers because only they
 *   know whether they are a server action or a render.
 *
 * NEVER THROWS. Every failure is a named string a surface can print.
 */

type ServiceClient = SupabaseClient<Database>;
type AnyClient =
  | SupabaseClient<Database>
  | Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export type EvaluateResult =
  | { ok: true; impact: TradeImpact }
  | { ok: false; error: string };

/**
 * A proposal that has been checked against the league, ready to evaluate.
 *
 * Carries the FINDER league, not the whole world. That distinction is the point
 * of the split: everything ownership checking needs (`teams[].players`,
 * `teams[].picks`) is in the finder league, and everything else (projections,
 * accuracy, defense splits, the schedule, the Power Pulse cache) is only needed
 * once we have decided to spend the expensive budget on this request.
 */
export type ValidatedProposal = {
  proposal: TradeProposal;
  finder: TradeFinderLeague;
  incoming: ResolvedAsset[];
  outgoing: ResolvedAsset[];
  sourceSlug: string | null;
  identity: RosterIdentity;
};



/**
 * Resolve one side's assets against ONE team's actual holdings.
 *
 * A player has to be on that roster. A pick has to be among that roster's
 * tradeable picks.
 *
 * HOW A PICK IS MATCHED, AND WHY IT IS TWO STEPS
 *   Season, round and ORIGINAL OWNER identify a pick. Season and round alone do
 *   not: one roster in a real league holds nine different 2027 1sts, worth
 *   different amounts because each lands wherever its original team finishes,
 *   and a map keyed on season and round kept whichever one it saw last. Eight
 *   picks were untradeable and the ninth answered for all of them.
 *
 *   So an asset carrying an original owner is matched on all three, exactly. If
 *   that roster does not hold THAT pick, the trade is rejected rather than
 *   quietly resolved to a same-round pick it does hold, which would evaluate a
 *   different deal to the one that was proposed.
 *
 *   An asset with no original owner is a link written before the field existed.
 *   Those fall back to the first pick matching season and round, which is what
 *   they have always resolved to. Not ideal and not new; the alternative is
 *   breaking every shared trade in existence.
 *
 *   The slot bucket is never part of the match. It is our estimate rather than
 *   the league's fact, so requiring it to agree would reject a real pick over a
 *   label we chose ourselves.
 */
export function resolveAgainstTeam(
  assets: BuildAsset[],
  team: TradeImpactWorld["finder"]["teams"][number],
): { resolved: ResolvedAsset[]; missing: string[] } {
  const byPlayer = new Map(team.players.map((p) => [p.playerId, p]));
  const picksByIdentity = new Map<string, (typeof team.picks)[number]>();
  const firstByRound = new Map<string, (typeof team.picks)[number]>();
  for (const pick of team.picks) {
    picksByIdentity.set(
      `k:${pick.season}:${pick.round}:${pick.originalRosterId}`,
      pick,
    );
    // First wins, so a legacy link resolves to the same pick on every render
    // rather than to whichever one the roster read happened to order last.
    const roundKey = `k:${pick.season}:${pick.round}`;
    if (!firstByRound.has(roundKey)) firstByRound.set(roundKey, pick);
  }

  const resolved: ResolvedAsset[] = [];
  const missing: string[] = [];

  for (const asset of assets) {
    if (asset.kind === "player") {
      const player = byPlayer.get(asset.playerId);
      if (!player) {
        missing.push("a player who is not on that roster");
        continue;
      }
      resolved.push({
        kind: "player",
        playerId: player.playerId,
        sleeperId: player.sleeperId,
        name: player.name,
        position: player.position,
        team: player.team,
        value: player.hasValue ? player.value : 0,
        // An unpriced player (a defender, or anyone with no value row) is left
        // out of the value margin and reads "No market value", never 0.
        priced: player.hasValue,
        age: player.age,
        projPoints: player.projPoints,
        isInactive: player.isInactive,
      });
      continue;
    }

    const pick =
      asset.originalRosterId === undefined
        ? firstByRound.get(`k:${asset.season}:${asset.round}`)
        : picksByIdentity.get(
            `k:${asset.season}:${asset.round}:${asset.originalRosterId}`,
          );
    if (!pick) {
      missing.push(`a ${asset.season} round ${asset.round} pick that roster does not hold`);
      continue;
    }
    resolved.push({
      kind: "pick",
      key: pick.key,
      label: pick.label,
      season: pick.season,
      round: pick.round,
      pickPosition: pick.pickPosition,
      originalRosterId: pick.originalRosterId,
      isOwnPick: pick.isOwnPick,
      originalOwnerHandle: pick.originalOwnerHandle,
      originalTeamName: pick.originalTeamName,
      positionEstimated: pick.positionEstimated,
      value: pick.hasValue ? pick.value : 0,
      priced: pick.hasValue,
    });
  }

  return { resolved, missing };
}

/**
 * Check a proposal against the league. Cheap: no projection, no simulation.
 *
 * Run this BEFORE claiming a rate-limit slot. It is the whole reason the
 * expensive half is a separate function.
 */
export async function validateProposal(
  supabase: AnyClient,
  admin: ServiceClient,
  params: {
    sleeperLeagueId: string;
    sourceSlug: string | null;
    identity: Parameters<typeof loadTradeImpactWorld>[2]["identity"];
    proposal: TradeProposal;
    /** A league the caller already read. See loadTradeImpactWorld. */
    finder?: Parameters<typeof loadTradeImpactWorld>[2]["finder"];
  },
): Promise<{ ok: true; validated: ValidatedProposal } | { ok: false; error: string }> {
  const { proposal } = params;

  if (proposal.myRosterId === proposal.theirRosterId) {
    return { ok: false, error: "A trade needs two different teams." };
  }
  if (proposal.incoming.length === 0 && proposal.outgoing.length === 0) {
    return { ok: false, error: "Add at least one player or pick to evaluate a trade." };
  }
  if (
    proposal.incoming.length > MAX_BUILD_ASSETS_PER_SIDE ||
    proposal.outgoing.length > MAX_BUILD_ASSETS_PER_SIDE
  ) {
    return {
      ok: false,
      error: `A side can hold at most ${MAX_BUILD_ASSETS_PER_SIDE} assets.`,
    };
  }

  // The ONLY read this function makes, and the reason the split exists. It is
  // roughly ten queries against tables the league deep view has already filled;
  // the world load behind the rate-limit claim is twice that again plus a
  // megabyte of projection rows.
  const finder =
    params.finder ??
    (await loadTradeFinderLeague(supabase, {
      sleeperLeagueId: params.sleeperLeagueId,
      sourceSlug: params.sourceSlug,
      identity: params.identity,
    }));
  if (!finder) {
    return {
      ok: false,
      error: "We cannot price trades in this league yet. See the Overview tab.",
    };
  }
  void admin;

  const mine = finder.teams.find((t) => t.rosterId === proposal.myRosterId);
  const theirs = finder.teams.find((t) => t.rosterId === proposal.theirRosterId);
  if (!mine || !theirs) {
    return { ok: false, error: "One of those teams is not in this league." };
  }

  // The security-relevant step. Incoming must come off THEIR roster, outgoing
  // off MINE, checked against the database rather than believed. A forged
  // proposal would otherwise produce a confident, fully reasoned evaluation of a
  // trade that cannot happen.
  const incoming = resolveAgainstTeam(proposal.incoming, theirs);
  const outgoing = resolveAgainstTeam(proposal.outgoing, mine);
  const missing = [...incoming.missing, ...outgoing.missing];
  if (missing.length > 0) {
    return {
      ok: false,
      error:
        "This trade includes " +
        missing[0] +
        ". Rosters move, so a saved link can go stale. Rebuild it below.",
    };
  }

  return {
    ok: true,
    validated: {
      proposal,
      finder,
      incoming: incoming.resolved,
      outgoing: outgoing.resolved,
      sourceSlug: params.sourceSlug,
      identity: params.identity,
    },
  };
}

/** Every projectable candidate on one roster, per remaining week. */
function buildRosterWeeks(
  world: TradeImpactWorld,
  sleeperRosterId: number,
  excludeSleeperIds: Set<string>,
): Map<number, LineupCandidate[]> {
  const byWeek = new Map<number, LineupCandidate[]>();
  for (const week of world.remainingWeeks) byWeek.set(week, []);

  const roster = world.rosters.find((r) => r.sleeperRosterId === sleeperRosterId);
  if (!roster) return byWeek;

  // IR and taxi players cannot start, so they are not lineup candidates. They
  // are still tradeable, which is why they are excluded here and not upstream.
  const cannotStart = new Set([...roster.reserveSleeperIds, ...roster.taxiSleeperIds]);

  for (const sleeperId of roster.playerSleeperIds) {
    if (excludeSleeperIds.has(sleeperId)) continue;
    if (cannotStart.has(sleeperId)) continue;
    const player = world.players.get(sleeperId);
    if (!player) continue;

    const accuracy = world.accuracy.get(player.playerId) ?? null;
    const reliability = reliabilityMultiplier(accuracy, world.settings);

    for (const week of world.remainingWeeks) {
      const projected = projectPlayerWeek({
        projection: world.projections.get(`${player.playerId}|${week}`),
        subject: { position: player.position, injuryStatus: player.injuryStatus },
        accuracy,
        reliability,
        scoringSettings: world.league.scoringSettings,
        defense: world.defense,
        defenseSeasons: world.defenseSeasons,
        week,
        currentWeek: world.currentWeek,
        settings: world.settings,
      });
      if (!projected) continue;
      byWeek.get(week)?.push({
        playerId: player.playerId,
        position: player.position,
        ...(world.idpReads?.idpEnabled
          ? { eligible: pulseEligibility(player.position, player.eligible) }
          : {}),
        points: projected.points,
        sigma: projected.sigma,
      });
    }
  }

  return byWeek;
}

/** Projected candidates for assets ARRIVING on a roster. */
function buildIncomingWeeks(
  world: TradeImpactWorld,
  assets: ResolvedAsset[],
): Map<number, LineupCandidate[]> {
  const byWeek = new Map<number, LineupCandidate[]>();
  for (const week of world.remainingWeeks) byWeek.set(week, []);

  for (const asset of assets) {
    // A pick cannot start in a lineup, which is the whole reason Power Pulse
    // ignores picks. It still moves the value number.
    if (asset.kind !== "player") continue;
    if (asset.isInactive) continue;
    if (!asset.sleeperId) continue;
    const player = world.players.get(asset.sleeperId);
    if (!player) continue;

    const accuracy = world.accuracy.get(player.playerId) ?? null;
    const reliability = reliabilityMultiplier(accuracy, world.settings);

    for (const week of world.remainingWeeks) {
      const projected = projectPlayerWeek({
        projection: world.projections.get(`${player.playerId}|${week}`),
        subject: { position: player.position, injuryStatus: player.injuryStatus },
        accuracy,
        reliability,
        scoringSettings: world.league.scoringSettings,
        defense: world.defense,
        defenseSeasons: world.defenseSeasons,
        week,
        currentWeek: world.currentWeek,
        settings: world.settings,
      });
      if (!projected) continue;
      byWeek.get(week)?.push({
        playerId: player.playerId,
        position: player.position,
        ...(world.idpReads?.idpEnabled
          ? { eligible: pulseEligibility(player.position, player.eligible) }
          : {}),
        points: projected.points,
        sigma: projected.sigma,
      });
    }
  }

  return byWeek;
}

function sumValue(assets: ResolvedAsset[]): number {
  return assets.reduce((total, a) => total + a.value, 0);
}

function pickCount(assets: ResolvedAsset[]): number {
  return assets.filter((a) => a.kind === "pick").length;
}

/**
 * Value-weighted average age change.
 *
 * Weighted, because swapping a 1200-point 23 year old for a 1200-point 30 year
 * old is the move, and an unweighted mean over a package containing a 40-point
 * bench body would drown it.
 */
function ageDeltaOf(incoming: ResolvedAsset[], outgoing: ResolvedAsset[]): number | null {
  const weighted = (assets: ResolvedAsset[]): { sum: number; weight: number } => {
    let sum = 0;
    let weight = 0;
    for (const a of assets) {
      if (a.kind !== "player" || a.age === null) continue;
      const w = Math.max(1, a.value);
      sum += a.age * w;
      weight += w;
    }
    return { sum, weight };
  };
  const inA = weighted(incoming);
  const outA = weighted(outgoing);
  if (inA.weight === 0 || outA.weight === 0) return null;
  return inA.sum / inA.weight - outA.sum / outA.weight;
}

function toSuggestionAssets(assets: ResolvedAsset[]): SuggestionAsset[] {
  return assets.map((a) =>
    a.kind === "player"
      ? {
          kind: "player" as const,
          playerId: a.playerId,
          sleeperId: a.sleeperId,
          name: a.name,
          position: a.position,
          team: a.team,
          value: a.value,
          age: a.age,
          projPoints: a.projPoints,
        }
      : {
          kind: "pick" as const,
          key: a.key,
          label: a.label,
          season: a.season,
          round: a.round,
          value: a.value,
          pickPosition: a.pickPosition,
          positionEstimated: a.positionEstimated,
        },
  );
}

/**
 * A team's total trade value.
 *
 * Picks count when the league prices them, and leaving them out was a real bug:
 * `valueDelta` has always counted a pick on either side, so a players-only base
 * made `valueAfter = valueBefore + valueDelta` internally inconsistent, and it
 * skewed the percentage-of-roster threshold the value reasons fire on. In a
 * dynasty league picks are a large share of what a rebuilding team owns, which
 * is exactly the team the value figure is for.
 */
function teamValueOf(
  team: TradeImpactWorld["finder"]["teams"][number],
  allowPicks: boolean,
): number {
  const players = team.players.reduce((total, p) => total + (p.hasValue ? p.value : 0), 0);
  if (!allowPicks) return players;
  return players + team.picks.reduce((total, k) => total + (k.hasValue ? k.value : 0), 0);
}

/**
 * The weakest starting slot, before and after.
 *
 * Reads the per-slot averages `computeRosterSwap` already produced. It used to
 * rebuild every weekly lineup a second time to recover them, which was 28 exact
 * augmenting-path fills to find a number the swap had computed and discarded.
 *
 * Returns the slot's raw roster_positions token; the caller is responsible for
 * turning `SUPER_FLEX` into something a person would say out loud.
 *
 * A LIMIT WORTH KNOWING ABOUT. `buildOptimalLineup` guarantees the optimal
 * TOTAL, not a canonical assignment of players to interchangeable slots. Offer a
 * league running WR and FLEX a much better receiver and the augmenting path may
 * seat him in FLEX and slide the incumbent into WR, so the WR slot's own figure
 * does not move even though the lineup got better. The `fills-hole` reason
 * therefore requires the weakest slot to actually improve before it fires: when
 * the upgrade lands somewhere else, the reason stays quiet rather than reporting
 * a slot that did not change. Silence is the right failure here, and the lineup
 * gain is reported by `lineup-gain` regardless.
 */
function weakestSlotOf(
  slots: string[],
  swap: { slotPointsBefore: number[]; slotPointsAfter: number[] },
): { label: string; before: number; after: number } | null {
  if (slots.length === 0 || swap.slotPointsBefore.length !== slots.length) return null;
  let worst = 0;
  for (let i = 1; i < swap.slotPointsBefore.length; i += 1) {
    if (swap.slotPointsBefore[i] < swap.slotPointsBefore[worst]) worst = i;
  }
  return {
    label: slots[worst],
    before: swap.slotPointsBefore[worst],
    after: swap.slotPointsAfter[worst],
  };
}

/**
 * Which position lost the most starter output, and by how much.
 *
 * Only a position this team sends a starter from. A better player arriving at
 * another position can take the FLEX and push a starter to the bench, which
 * lowers that position's figure without the deal having thinned it. And the
 * starters sent from it must have supplied at least half the drop: one bye week
 * of cover is not why a position lost ten points. Half, not all, because a real
 * starter can leave in a deal that also brings in a FLEX player.
 */
export function depthCostOf(
  positionBefore: Record<string, number>,
  positionAfter: Record<string, number>,
  outgoing: ResolvedAsset[],
  outgoingStarterPoints: Record<string, number>,
): { position: string; gap: number } | null {
  const sent: Record<string, number> = {};
  for (const a of outgoing) {
    if (a.kind !== "player") continue;
    sent[a.position] = (sent[a.position] ?? 0) + (outgoingStarterPoints[a.playerId] ?? 0);
  }
  let worst: { position: string; gap: number } | null = null;
  for (const [position, supplied] of Object.entries(sent)) {
    const gap = (positionBefore[position] ?? 0) - (positionAfter[position] ?? 0);
    if (gap <= 0 || supplied < gap / 2) continue;
    if (!worst || gap > worst.gap) worst = { position, gap };
  }
  return worst;
}

/**
 * The expensive half. Only call this after `validateProposal` has passed AND a
 * rate-limit slot has been claimed.
 */
export async function evaluateValidatedTrade(
  supabase: AnyClient,
  admin: ServiceClient,
  validated: ValidatedProposal,
  opts: {
    /**
     * The reader's Compete or Rebuild choice, off the wire. Read only in a
     * dynasty league; anything else (or nothing) falls back to the mode
     * inferred from the reader's own team, exactly as the suggestion tab does.
     */
    strategy?: string | null;
  } = {},
): Promise<EvaluateResult> {
  const { proposal, incoming, outgoing } = validated;

  // THE EXPENSIVE READ, and it lives here rather than in validateProposal on
  // purpose. Roughly twenty round trips plus a megabyte of projection rows, all
  // of it behind the rate-limit claim the caller has already made. Putting it in
  // the validator meant a proposal naming a player who is not on the roster paid
  // for the whole thing and never touched the meter.
  const loaded = await loadTradeImpactWorld(supabase, admin, {
    sleeperLeagueId: validated.finder.sleeperLeagueId,
    sourceSlug: validated.sourceSlug,
    identity: validated.identity,
    involvedRosterIds: [proposal.myRosterId, proposal.theirRosterId],
    finder: validated.finder,
  });
  if (!loaded.ok) return { ok: false, error: loaded.error };
  const world = loaded.world;

  const mineTeam = world.finder.teams.find((t) => t.rosterId === proposal.myRosterId);
  const theirTeam = world.finder.teams.find((t) => t.rosterId === proposal.theirRosterId);
  if (!mineTeam || !theirTeam) {
    return { ok: false, error: "One of those teams is not in this league." };
  }

  // Only slots the projection model can fill, under the slot map the IDP switch
  // chose (plan R-25). Off, defensive slots are dropped for the same reason
  // Power Pulse drops them: filling them with zero would drag every team toward
  // a floor no roster can reach. On, they are filled with projected defenders.
  const slots = startingSlots(world.league.rosterPositions, world.idpReads?.slotMap);
  const weeks = world.remainingWeeks;

  const outgoingPlayerIds = outgoing
    .filter((a): a is Extract<ResolvedAsset, { kind: "player" }> => a.kind === "player")
    .map((a) => a.playerId);
  const incomingPlayerIds = incoming
    .filter((a): a is Extract<ResolvedAsset, { kind: "player" }> => a.kind === "player")
    .map((a) => a.playerId);

  // TWO projection passes, not five.
  //
  // Each roster is projected ONCE, in its current state. computeRosterSwap
  // derives every "after" figure from that by filtering out what leaves and
  // concatenating what arrives, because a player's projection does not depend
  // on which roster he sits on. The earlier version called buildRosterWeeks five times over
  // overlapping player sets, which at 30 startable players and 14 remaining
  // weeks was about 1260 redundant projectPlayerWeek calls per evaluation.
  const mineBefore = buildRosterWeeks(world, proposal.myRosterId, new Set<string>());
  const theirBefore = buildRosterWeeks(world, proposal.theirRosterId, new Set<string>());
  const incomingWeeks = buildIncomingWeeks(world, incoming);
  const outgoingWeeks = buildIncomingWeeks(world, outgoing);

  const mineSwap = computeRosterSwap({
    slots,
    slotMap: world.idpReads?.slotMap,
    weeks,
    rosterByWeek: mineBefore,
    incomingByWeek: incomingWeeks,
    outgoingPlayerIds,
  });
  const theirSwap = computeRosterSwap({
    slots,
    slotMap: world.idpReads?.slotMap,
    weeks,
    rosterByWeek: theirBefore,
    incomingByWeek: outgoingWeeks,
    outgoingPlayerIds: incomingPlayerIds,
  });

  const lineupUnavailable = weeks.length === 0 || world.projections.size === 0;

  // ---- the one lineup figure ----------------------------------------------
  // The headline lineup change is read off the SAME projections, window,
  // injury discount and fill the suggestion card used (lib/trade-finder-data.ts
  // and lineupChange in lib/trade-finder/rank.ts), so the card and this
  // evaluation print one number for one deal. The week-by-week strip and the
  // simulation below still project every remaining week, because they answer
  // a different question: which games move, and what that does to the season.
  const finderSlots = world.finder.startingSlots;
  const refsFrom = (
    assets: ResolvedAsset[],
    holder: typeof mineTeam,
  ): AssetRef[] => {
    const byId = new Map(holder.players.map((p) => [p.playerId, p]));
    const out: AssetRef[] = [];
    for (const a of assets) {
      if (a.kind !== "player") continue;
      const player = byId.get(a.playerId);
      if (player) out.push({ kind: "player", player });
    }
    return out;
  };
  // A team with no title left to play for plays no more games that count.
  const outIds = world.finder.seasonComplete ? [] : (world.finder.outRosterIds ?? []);
  const mineOut = outIds.includes(proposal.myRosterId);
  const theirOut = outIds.includes(proposal.theirRosterId);
  const noLineup = { before: null, after: null, delta: null };
  const mineLineup = mineOut ? noLineup : lineupChange(
    { team: mineTeam, startingTotal: lineupTotal(finderSlots, mineTeam.players) },
    finderSlots,
    refsFrom(incoming, theirTeam),
    refsFrom(outgoing, mineTeam),
  );
  const theirLineup = theirOut ? noLineup : lineupChange(
    { team: theirTeam, startingTotal: lineupTotal(finderSlots, theirTeam.players) },
    finderSlots,
    refsFrom(outgoing, mineTeam),
    refsFrom(incoming, theirTeam),
  );

  const leagueKind = world.finder.leagueKind;
  const chopped = leagueKind === "chopped";

  // ---- season simulation ---------------------------------------------------
  // Baseline: every OTHER team from the Power Pulse cache, the two involved
  // teams from our own computation. See lib/trade-impact/load.ts for why.
  const baseline = new Map<number, WeeklyDistribution>();
  for (const [rosterId, dist] of world.cachedWeekly) baseline.set(rosterId, dist);
  baseline.set(proposal.myRosterId, mineSwap.weeklyBefore);
  baseline.set(proposal.theirRosterId, theirSwap.weeklyBefore);

  const replacements = new Map<number, WeeklyDistribution>([
    [proposal.myRosterId, mineSwap.weeklyAfter],
    [proposal.theirRosterId, theirSwap.weeklyAfter],
  ]);

  const upcoming = world.schedule.filter(
    (w) => !w.isFinal && w.week >= world.currentWeek && w.week < world.league.playoffWeekStart,
  );

  // Every roster needs a distribution or the simulation is scoring a league it
  // only half knows, which is worse than saying nothing.
  // A roster with no players is never scored by Power Pulse, so it has no
  // distribution to wait for and no part in the simulation.
  const simulatedRosters = whatIfRosters(world.rosters, [
    proposal.myRosterId,
    proposal.theirRosterId,
  ]);
  const everyRosterCovered = simulatedRosters.every((r) => baseline.has(r.sleeperRosterId));
  // A chopped league has no head to head schedule, so a season simulation of
  // wins and playoffs would describe a game the league is not playing. Its
  // season figure is survival this week, worked out below.
  const sim =
    // With no unplayed week before the odds' own cut-off there is nothing to
    // simulate in a league with no playoffs.
    !chopped && !lineupUnavailable && everyRosterCovered &&
    !(world.league.hasPlayoffs === false && upcoming.length === 0)
      ? simulateWithReplacements({
          rosters: simulatedRosters,
          baseline,
          replacements,
          upcoming,
          options: leagueSimOptions(world.league, world.settings.simulation),
        })
      : null;

  const noPlayoffs = world.league.hasPlayoffs === false;
  const lastWeek = lastLeagueWeek(
    world.league,
    world.finder.teams.length,
    world.schedule.at(-1)?.week,
  );
  const gaps: ImpactGaps = {
    lineup: mineLineup.delta === null,
    ...(mineOut ? { readerOut: true } : {}),
    ...(theirOut ? { theirOut: true } : {}),
    ...(noPlayoffs ? { noPlayoffs: true } : {}),
    // The last week the simulation counted, from the weeks it was given.
    ...(noPlayoffs && sim !== null && upcoming.length > 0
      ? { oddsThroughWeek: Math.max(...upcoming.map((w) => w.week)) }
      : {}),
    simulation: sim === null,
    simulationCause:
      sim !== null
        ? undefined
        : chopped
          ? "chopped"
          : // "Over" is said only when the league is finished or its own last
            // week is behind, and "playoffs" only for a league that has them.
            world.finder.seasonComplete || world.currentWeek > lastWeek
            ? "season-over"
            : !noPlayoffs &&
                regularSeasonOver(world.league.playoffWeekStart, world.currentWeek, world.schedule)
              ? world.finder.seasonDone
                ? "playoffs-out"
                : "playoffs"
              : world.schedule.length === 0
                ? "not-started"
                : noPlayoffs && world.currentWeek >= world.league.playoffWeekStart
                  ? "late-season"
                  : upcoming.length === 0
                    ? "schedule-missing"
                    : world.projections.size === 0
                      ? "no-projections"
                      : world.cachedWeeklySourceMismatch
                        ? "engine-switch"
                        : world.cachedWeeklyOutOfDate
                          ? "out-of-date"
                          : "not-built",
    picks: !world.finder.allowPicks,
  };

  const opponentFor = (rosterId: number, week: number): number | null => {
    const scheduled = world.schedule.find((w) => w.week === week);
    return scheduled?.opponents.get(rosterId) ?? null;
  };
  const teamNameFor = (rosterId: number | null): string | null => {
    if (rosterId === null) return null;
    return world.finder.teams.find((t) => t.rosterId === rosterId)?.teamName ?? null;
  };

  const buildWeeks = (
    swap: typeof mineSwap,
    rosterId: number,
  ): WeekImpact[] =>
    swap.weeks.map((w) => {
      const opponentRosterId = opponentFor(rosterId, w.week);
      const opponentDist =
        opponentRosterId === null ? null : baseline.get(opponentRosterId)?.get(w.week) ?? null;
      const own = { mean: w.beforeTotal, sigma: swap.weeklyBefore.get(w.week)?.sigma ?? 0 };
      const ownAfter = { mean: w.afterTotal, sigma: swap.weeklyAfter.get(w.week)?.sigma ?? 0 };
      return {
        week: w.week,
        opponentRosterId,
        opponentName: teamNameFor(opponentRosterId),
        beforeMean: w.beforeTotal,
        afterMean: w.afterTotal,
        delta: w.delta,
        winProbBefore: opponentDist
          ? winProbability(own.mean, own.sigma, opponentDist.mean, opponentDist.sigma)
          : null,
        winProbAfter: opponentDist
          ? winProbability(ownAfter.mean, ownAfter.sigma, opponentDist.mean, opponentDist.sigma)
          : null,
      };
    });

  const statusOf = (team: typeof mineTeam) => team.statusLabel ?? null;

  /**
   * Season figures, anchored on Power Pulse's cache.
   *
   * "Before" is the figure Power Pulse shows for this team, so the evaluation,
   * the card and the Power Pulse page all start from one number. The simulation
   * supplies only the CHANGE (its after minus its own before), because its own
   * before is a fresh Monte Carlo run that lands a little off the cached one,
   * and printing it would put two "projected wins" for one team on the site.
   * Where the cache holds no figure the simulation's own before stands in.
   */
  const anchored = (
    cached: number | null | undefined,
    simBefore: number | undefined,
    simAfter: number | undefined,
    probability: boolean,
  ): { before: number | null; after: number | null } => {
    if (simBefore === undefined || simAfter === undefined) return { before: null, after: null };
    const before = typeof cached === "number" && Number.isFinite(cached) ? cached : simBefore;
    const raw = before + (simAfter - simBefore);
    return { before, after: probability ? Math.min(Math.max(raw, 0), 1) : raw };
  };
  const seasonFor = (team: typeof mineTeam, rosterId: number) => {
    const b = sim?.before.get(rosterId);
    const a = sim?.after.get(rosterId);
    return {
      wins: anchored(team.pulse?.projectedWins, b?.expectedWins, a?.expectedWins, false),
      playoff:
        world.league.hasPlayoffs === false
          ? { before: null, after: null }
          : anchored(team.pulse?.playoffOdds, b?.playoffOdds, a?.playoffOdds, true),
      title:
        world.league.hasPlayoffs === false
          ? { before: null, after: null }
          : anchored(team.pulse?.titleOdds, b?.titleOdds, a?.titleOdds, true),
    };
  };
  /**
   * Chopped: the chance of surviving this week's cut, before (Power Pulse's
   * figure) and after, priced with the same lineup change and the same math the
   * card used (survivalDeltaFor in lib/trade-finder/pulse.ts).
   */
  const survivalFor = (
    team: typeof mineTeam,
    lineupDelta: number | null,
  ): { before: number | null; after: number | null } => {
    if (!chopped) return { before: null, after: null };
    const chop = team.pulse?.chopOdds;
    if (typeof chop !== "number" || !Number.isFinite(chop)) return { before: null, after: null };
    const before = 1 - chop;
    const delta = survivalDeltaFor(lineupDelta, team.pulse);
    return {
      before,
      after: delta === null ? null : Math.min(Math.max(before + delta, 0), 1),
    };
  };
  const mineSeason = seasonFor(mineTeam, proposal.myRosterId);
  const theirSeason = seasonFor(theirTeam, proposal.theirRosterId);
  const mineSurvival = survivalFor(mineTeam, mineLineup.delta);
  const theirSurvival = survivalFor(theirTeam, theirLineup.delta);

  const mineImpact: TeamImpact = {
    rosterId: proposal.myRosterId,
    teamName: mineTeam.teamName,
    statusKey: mineTeam.statusKey,
    statusLabel: statusOf(mineTeam),
    pulseRank: mineTeam.pulseRank,
    valueBefore: teamValueOf(mineTeam, world.finder.allowPicks),
    valueAfter: 0,
    valueDelta: sumValue(incoming) - sumValue(outgoing),
    ageDelta: ageDeltaOf(incoming, outgoing),
    pickCountDelta: pickCount(incoming) - pickCount(outgoing),
    lineupBefore: mineLineup.before,
    lineupAfter: mineLineup.after,
    lineupDelta: mineLineup.delta,
    weeks: lineupUnavailable || mineOut ? [] : buildWeeks(mineSwap, proposal.myRosterId),
    weeksImproved: mineOut ? 0 : mineSwap.weeksImproved,
    weeksWorsened: mineOut ? 0 : mineSwap.weeksWorsened,
    incomingStartWeeks: mineOut ? {} : mineSwap.incomingStartWeeks,
    outgoingStartWeeks: mineOut ? {} : mineSwap.outgoingStartWeeks,
    incomingStarterPoints: mineSwap.incomingStarterPoints,
    outgoingStarterPoints: mineSwap.outgoingStarterPoints,
    projectedWinsBefore: mineSeason.wins.before,
    projectedWinsAfter: mineSeason.wins.after,
    playoffOddsBefore: mineSeason.playoff.before,
    playoffOddsAfter: mineSeason.playoff.after,
    titleOddsBefore: mineSeason.title.before,
    titleOddsAfter: mineSeason.title.after,
    survivalBefore: mineSurvival.before,
    survivalAfter: mineSurvival.after,
    positionBefore: mineSwap.positionPointsBefore,
    positionAfter: mineSwap.positionPointsAfter,
    incoming,
    outgoing,
  };
  mineImpact.valueAfter = mineImpact.valueBefore + mineImpact.valueDelta;

  const theirImpact: TeamImpact = {
    rosterId: proposal.theirRosterId,
    teamName: theirTeam.teamName,
    statusKey: theirTeam.statusKey,
    statusLabel: statusOf(theirTeam),
    pulseRank: theirTeam.pulseRank,
    valueBefore: teamValueOf(theirTeam, world.finder.allowPicks),
    valueAfter: 0,
    valueDelta: sumValue(outgoing) - sumValue(incoming),
    ageDelta: ageDeltaOf(outgoing, incoming),
    pickCountDelta: pickCount(outgoing) - pickCount(incoming),
    lineupBefore: theirLineup.before,
    lineupAfter: theirLineup.after,
    lineupDelta: theirLineup.delta,
    weeks: lineupUnavailable || theirOut ? [] : buildWeeks(theirSwap, proposal.theirRosterId),
    weeksImproved: theirOut ? 0 : theirSwap.weeksImproved,
    weeksWorsened: theirOut ? 0 : theirSwap.weeksWorsened,
    incomingStartWeeks: theirOut ? {} : theirSwap.incomingStartWeeks,
    outgoingStartWeeks: theirOut ? {} : theirSwap.outgoingStartWeeks,
    incomingStarterPoints: theirSwap.incomingStarterPoints,
    outgoingStarterPoints: theirSwap.outgoingStarterPoints,
    projectedWinsBefore: theirSeason.wins.before,
    projectedWinsAfter: theirSeason.wins.after,
    playoffOddsBefore: theirSeason.playoff.before,
    playoffOddsAfter: theirSeason.playoff.after,
    titleOddsBefore: theirSeason.title.before,
    titleOddsAfter: theirSeason.title.after,
    survivalBefore: theirSurvival.before,
    survivalAfter: theirSurvival.after,
    positionBefore: theirSwap.positionPointsBefore,
    positionAfter: theirSwap.positionPointsAfter,
    incoming: outgoing,
    outgoing: incoming,
  };
  theirImpact.valueAfter = theirImpact.valueBefore + theirImpact.valueDelta;

  // Signal Check, as a second opinion that decides nothing. A failure here must
  // not cost the reader the rest of the evaluation. The settings read rides
  // alongside it: the call's value margin uses the same consolidation curve
  // Signal Check grades with, and the suggestion engine ranks with.
  const [[graded], signalCheckSettings] = await Promise.all([
    gradeAssetPairsWithReport(admin, world.finder.sleeperLeague, [
      {
        incoming: toSuggestionAssets(incoming),
        outgoing: toSuggestionAssets(outgoing),
        counterpartyLabel: theirTeam.teamName,
      },
    ]).catch(() => [null]),
    loadSignalCheckSettings(admin).catch(() => null),
  ]);
  const grade = graded?.grade;

  // Priced assets only: a defender or an unpriced pick is left out of the
  // margin entirely rather than counted as a zero-value package piece.
  const value = consolidatedTotals(
    incoming.filter(isPriced).map((a) => a.value),
    outgoing.filter(isPriced).map((a) => a.value),
    {
      config:
        signalCheckSettings && signalCheckSettings.qualityEnabled
          ? signalCheckSettings.quality
          : DEFAULT_TRADE_QUALITY_CONFIG,
      poolMax: world.finder.poolMax,
    },
  );

  // Which question the call answers. Redraft and chopped are always win-now;
  // a dynasty reader's Compete or Rebuild choice wins, and without one the mode
  // is inferred from their own team, the same rule the suggestion tab opens on.
  const inferred = inferStrategy(
    leagueKind,
    mineTeam.statusKey,
    world.finder.seasonDone,
    world.league.hasPlayoffs,
  );
  const asked = leagueKind === "dynasty" ? readTradeStrategy(opts.strategy) : null;
  const strategy = asked ?? inferred.strategy;
  const strategyReason =
    asked && asked !== inferred.strategy ? `${strategyLabel(asked)}, as you chose.` : inferred.reason;

  // The weeks the headline lineup figure is averaged over, as the window has
  // them: it already stops at the league's own last week.
  const lineupSpan = world.finder.lineupWindow;

  const reasonInput = {
    lineupSpan,
    value: { valueIn: value.valueIn, valueOut: value.valueOut },
    mine: mineImpact,
    theirs: theirImpact,
    gaps,
    weeksConsidered: weeks.length,
    isDynasty: world.finder.isDynasty,
    grade: grade ?? null,
    weakestSlot: (() => {
      if (lineupUnavailable || mineOut) return null;
      const weakest = weakestSlotOf(slots, mineSwap);
      // The reason prints this. A reader should see "Your SUPERFLEX", never
      // "Your SUPER_FLEX".
      return weakest ? { ...weakest, label: slotLabel(weakest.label) } : null;
    })(),
    depthCost: mineOut ? null : depthCostOf(
      mineSwap.positionPointsBefore,
      mineSwap.positionPointsAfter,
      outgoing,
      mineSwap.outgoingStarterPoints,
    ),
    // Only when defenders are lineup candidates here. With the switch off a
    // defender is never loaded, so he adds no wins either, and "judged on
    // projected wins only" would describe a judgment that was not made.
    unpricedDefenders: world.idpReads?.loadsDefenders
      ? [...incoming, ...outgoing].filter((a) => a.kind === "player" && isDefender(a.position)).length
      : 0,
  };

  // projPoints is null for every defender, so a player either lineup swap
  // seated or benched on a projection was not priced on value alone.
  const projected = new Set(
    [mineSwap, theirSwap].flatMap((swap) => [
      ...Object.keys(swap.incomingStartWeeks),
      ...Object.keys(swap.outgoingStartWeeks),
    ]),
  );
  const unpricedNames = [...incoming, ...outgoing]
    .filter((a): a is Extract<ResolvedAsset, { kind: "player" }> => a.kind === "player")
    .filter((a) => a.projPoints === null && !projected.has(a.playerId))
    .map((a) => a.name);
  const inactiveNames = [...incoming, ...outgoing]
    .filter((a): a is Extract<ResolvedAsset, { kind: "player" }> => a.kind === "player")
    .filter((a) => a.isInactive)
    .map((a) => a.name);

  return {
    ok: true,
    impact: {
      mine: mineImpact,
      theirs: theirImpact,
      reasons: buildTradeReasons(reasonInput),
      caveats: buildTradeCaveats({
        ...reasonInput,
        unpricedNames,
        inactiveNames,
        pickSourceDisplay: world.finder.pickSourceDisplay,
      }),
      grade: grade ?? null,
      gradeReport: graded?.report ?? null,
      gaps,
      weeksConsidered: weeks.length,
      isDynasty: world.finder.isDynasty,
      formatDisplay: world.finder.formatDisplay,
      sourceDisplay: world.finder.sourceDisplay,
      pickSourceDisplay: world.finder.pickSourceDisplay,
      leagueKind,
      strategy,
      strategyReason,
      value: { valueIn: value.valueIn, valueOut: value.valueOut },
      lineupWindow: world.finder.lineupWindow,
      ...(lineupSpan ? { lineupSpan } : {}),
    },
  };
}
