import type {
  BuilderPick,
  BuilderPlayer,
  BuilderTeam,
} from "@/components/trade-ideas/trade-builder";
import { proposalHref } from "@/lib/trade-impact/proposal-url";
import type { BuildAsset, TradeProposal } from "@/lib/trade-impact/types";

/**
 * The league builder's asset identity, lookups and running totals. The same
 * private helpers live in components/trade-ideas/trade-builder.tsx, which does
 * not export them; keep the two in step while both builders exist.
 */
export type LeagueSide = "in" | "out";
export type PickerKind = "player" | "pick";
export type PickAsset = Extract<BuildAsset, { kind: "pick" }>;

/**
 * Identity for deduping and removal. A pick is its season, round and ORIGINAL
 * OWNER. The slot bucket is left out: it is our own estimate and can change
 * between two page loads, which would make one pick look like two assets.
 */
export function assetKey(asset: BuildAsset): string {
  return asset.kind === "player"
    ? `p:${asset.playerId}`
    : `k:${asset.season}-${asset.round}-${asset.originalRosterId ?? "any"}`;
}

export function pickKey(pick: {
  season: number;
  round: number;
  originalRosterId: number;
}): string {
  return `k:${pick.season}-${pick.round}-${pick.originalRosterId}`;
}

export function fmtValue(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

/**
 * Matches on the same three facts the server matches on in
 * lib/trade-impact/evaluate.ts. An asset with no original owner came from a
 * link written before that field existed, and falls back to the first pick of
 * its season and round.
 */
export function resolvePick(team: BuilderTeam | null, asset: PickAsset): BuilderPick | null {
  if (!team) return null;
  const match = team.picks.filter((p) => p.season === asset.season && p.round === asset.round);
  if (match.length === 0) return null;
  if (asset.originalRosterId === undefined) return match[0];
  return match.find((p) => p.originalRosterId === asset.originalRosterId) ?? null;
}

/** Null when the team no longer holds the asset, which a stale link can cause. */
export function resolveAsset(
  team: BuilderTeam | null,
  asset: BuildAsset,
): BuilderPlayer | BuilderPick | null {
  if (asset.kind === "pick") return resolvePick(team, asset);
  return team?.players.find((p) => p.playerId === asset.playerId) ?? null;
}

/** One side added up, with how many of its assets had a price to add. */
export type SideSum = { total: number; priced: number; unpriced: number };

/**
 * Assets the team no longer holds are left out. An unpriced asset carries a
 * placeholder value of 0, so it is counted apart and never added.
 */
export function sideSum(team: BuilderTeam | null, assets: BuildAsset[]): SideSum {
  const sum: SideSum = { total: 0, priced: 0, unpriced: 0 };
  for (const asset of assets) {
    const found = resolveAsset(team, asset);
    if (!found) continue;
    if (found.noValue) {
      sum.unpriced += 1;
    } else {
      sum.priced += 1;
      sum.total += found.value;
    }
  }
  return sum;
}

export function sideTotal(team: BuilderTeam | null, assets: BuildAsset[]): number {
  return sideSum(team, assets).total;
}

/** A plain number is a side with nothing unpriced to report. */
export function asSideSum(side: number | SideSum): SideSum {
  return typeof side === "number" ? { total: side, priced: 0, unpriced: 0 } : side;
}

/** True when a side holds assets and none has a price, so it has no total. */
export function hasNoPrice(sum: SideSum): boolean {
  return sum.priced === 0 && sum.unpriced > 0;
}

/** Null when nothing was left out of a total that is shown. */
export function notCountedNote(...sums: SideSum[]): string | null {
  // A side with no total at all already says so in place of the figure.
  const count = sums.reduce((n, sum) => n + (hasNoPrice(sum) ? 0 : sum.unpriced), 0);
  if (count === 0) return null;
  return count === 1
    ? "1 asset with no market value is not counted."
    : `${count} assets with no market value are not counted.`;
}

/** A side with no total, in words that match how many assets it holds. */
function unpricedSide(sum: SideSum): string {
  return sum.unpriced === 1 ? "an asset with no market value" : "assets with no market value";
}

/** The sentence announced after every add, remove or team change. */
export function totalsSentence(inSide: number | SideSum, outSide: number | SideSum): string {
  const incoming = asSideSum(inSide);
  const outgoing = asSideSum(outSide);
  const noIn = hasNoPrice(incoming);
  const noOut = hasNoPrice(outgoing);
  const received = noIn ? unpricedSide(incoming) : `${fmtValue(incoming.total)} in value`;
  const sent = noOut
    ? unpricedSide(outgoing)
    : `${fmtValue(outgoing.total)}${noIn ? " in value" : ""}`;
  // A difference against a side with no price is not a fact, so none is given.
  const diff = incoming.total - outgoing.total;
  const direction =
    noIn || noOut
      ? null
      : Math.abs(diff) < 1
        ? "The two sides are level."
        : diff > 0
          ? `You are up ${fmtValue(Math.abs(diff))}.`
          : `You are down ${fmtValue(Math.abs(diff))}.`;
  return [`You receive ${received} and send ${sent}.`, direction, notCountedNote(incoming, outgoing)]
    .filter(Boolean)
    .join(" ");
}

/**
 * Where one trade is graded: the Trade Ideas build mode, at its evaluation. The
 * fragment is a real element outside the evaluation's Suspense boundary, so it
 * exists at first paint and the jump lands.
 */
export function tradeEvaluationHref(
  sleeperLeagueId: string,
  proposal: TradeProposal,
  context: Parameters<typeof proposalHref>[2],
): string {
  return `${proposalHref(sleeperLeagueId, proposal, context)}#trade-evaluation`;
}

/**
 * What a side already holds: the drawer's row key mapped to the stored key that
 * removes it. The two differ for a pick from an old link, stored without its
 * original owner ("k:2027-1-any") but shown in the drawer under its real one.
 */
export function addedKeys(team: BuilderTeam | null, assets: BuildAsset[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const asset of assets) {
    const stored = assetKey(asset);
    const found = asset.kind === "pick" ? resolvePick(team, asset) : null;
    map.set(found ? pickKey(found) : stored, stored);
  }
  return map;
}
