"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { resolveRateLimitActorKey } from "@/lib/rate-limit-actor";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import {
  claimSignalCheckRunSlot,
  SLOW_DOWN_MESSAGE,
  UNREADABLE_TRADE_MESSAGE,
} from "@/lib/signal-check/run-manual";
import type { BuilderView } from "@/lib/signal-check/builder-view";
import { pickAssetSchema, playerAssetSchema } from "@/lib/signal-check/rules/schema";
import { hasOversizedSide } from "@/lib/signal-check/side-ceiling";
import type { AnalysisInput, SideKey } from "@/lib/signal-check/types";
import { analyzeLeagueTrade } from "@/lib/trade-builder/analyze-league-trade";
import { loadCalculatorLeague, type CalculatorTeam } from "@/lib/trade-builder/load-calculator-league";
import { MAX_BUILD_ASSETS_PER_SIDE } from "@/lib/trade-impact/proposal-url";
import type { ResultAssetMeta, ResultAssetMetaBySide } from "./trade-result";

/**
 * Signal Check on a trade between two stored rosters.
 *
 * Open to everyone, so the order matters: read the shape, claim the loose entry
 * slot, check every asset against the stored rosters, and only then spend a
 * slot in the bucket runSignalCheck uses. A stale screen costs the reader
 * nothing from the budget that matters. Values, names, format and pick slots
 * all come from the stored league, never the request.
 *
 * A Signal Check side holds what that side RECEIVES, as on the Trade Ideas page
 * (lib/trade-impact/evaluate.ts). So side A is my team with what comes in, and
 * side B the other team with what I send.
 */

const STALE_ROSTERS_MESSAGE =
  "That trade no longer matches the league's rosters. Reload the page and rebuild it.";
const NO_FORMAT_MESSAGE = "FF Beacon does not publish values for this league's format yet.";
const FAILED_MESSAGE = "Something went wrong analyzing that trade. Please try again.";

const rosterIdSchema = z.number().int().min(0).max(100_000);

const assetSchema = z.discriminatedUnion("kind", [
  playerAssetSchema,
  pickAssetSchema
    .pick({ kind: true, season: true, round: true })
    .extend({
      originalRosterId: rosterIdSchema,
      // Accepted so the shared builder's assets can be sent as they are, and
      // ignored: the slot is re-derived from the stored league.
      pickPosition: z.enum(["early", "mid", "late", "unknown"]).optional(),
    })
    .strict(),
]);

const sideSchema = z.array(assetSchema).min(1).max(MAX_BUILD_ASSETS_PER_SIDE);

const inputSchema = z
  .object({
    sleeperLeagueId: z.string().regex(/^[0-9]{1,32}$/),
    myRosterId: rosterIdSchema,
    theirRosterId: rosterIdSchema,
    outgoing: sideSchema,
    incoming: sideSchema,
  })
  .strict()
  .refine((v) => v.myRosterId !== v.theirRosterId);

export type LeagueSignalCheckInput = z.input<typeof inputSchema>;

export type LeagueSignalCheckResult =
  | {
      ok: true;
      /** Side A is what my team receives, side B what it sends. */
      view: BuilderView;
      /** This action never saves, so both are always null. */
      shareId: string | null;
      shareUrl: string | null;
      /** One entry per asset, in the order of the view's assets. */
      assetMeta: ResultAssetMetaBySide;
      /** Side A is my team, side B the other one. */
      teamNames: Record<SideKey, string>;
    }
  | { ok: false; error: string };

/**
 * Claimed before the league is read, so a well-formed request that names the
 * wrong rosters cannot force unlimited reads. The same shape as
 * claimTradeEntrySlot in lib/trade-impact/rate-limit.ts.
 */
function claimLeagueEntrySlot(): Promise<boolean> {
  return claimRateLimitSlot({
    bucket: "signal-check-league-entry",
    max: 60,
    windowSeconds: 60,
  });
}

/**
 * One league's loads, all callers together: the actor meter alone lets many
 * addresses each force 60 loads of it a minute.
 */
function claimLeagueLoadSlot(sleeperLeagueId: string): Promise<boolean> {
  return claimRateLimitSlot({
    bucket: "signal-check-league-load",
    max: 120,
    windowSeconds: 60,
    sharedKey: `league:${sleeperLeagueId}`,
  });
}

/**
 * A signed-in caller goes on when the league's budget is spent, so two
 * addresses cannot lock a league's members out of it. Their own entry slot,
 * already claimed, still holds them to 60 a minute, so the worst case for one
 * league is 120 loads a minute plus 60 for each signed-in account. Guests stay
 * under the shared cap, however many addresses they use.
 *
 * Asked of the actor key, not the session cookie: a token that no longer names
 * a user is counted by address, and must not pass here as signed in.
 */
async function countedAsUser(): Promise<boolean> {
  const key = await resolveRateLimitActorKey(
    new Request("https://ffbeacon.internal/signal-check-league-load", { headers: await headers() }),
  );
  return key.startsWith("user:");
}

type ResolvedSide = { assets: AnalysisInput["sides"]["a"]; meta: ResultAssetMeta[] };

/** Null when the team does not hold every asset, or one is named twice. */
function resolveSide(
  assets: z.output<typeof sideSchema>,
  team: CalculatorTeam,
): ResolvedSide | null {
  const side: ResolvedSide = { assets: [], meta: [] };
  const seen = new Set<unknown>();
  for (const asset of assets) {
    if (asset.kind === "player") {
      const id = asset.playerId.toLowerCase();
      const player = team.players.find((p) => p.playerId === id);
      if (!player || seen.has(player)) return null;
      seen.add(player);
      side.assets.push({ kind: "player", playerId: player.playerId });
      side.meta.push({ kind: "player", sleeperId: player.sleeperId, round: null });
      continue;
    }
    const pick = team.picks.find(
      (p) =>
        p.season === asset.season &&
        p.round === asset.round &&
        p.originalRosterId === asset.originalRosterId,
    );
    if (!pick || seen.has(pick)) return null;
    seen.add(pick);
    side.assets.push({
      kind: "pick",
      season: pick.season,
      round: pick.round,
      ...(pick.pickPosition === "unknown"
        ? {}
        : { pickPosition: pick.pickPosition, slotEstimated: pick.positionEstimated }),
    });
    side.meta.push({ kind: "pick", sleeperId: null, round: pick.round });
  }
  return side;
}

export async function runLeagueSignalCheck(
  raw: LeagueSignalCheckInput,
): Promise<LeagueSignalCheckResult> {
  if (hasOversizedSide(raw, ["outgoing", "incoming"])) {
    return { ok: false, error: UNREADABLE_TRADE_MESSAGE };
  }
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: UNREADABLE_TRADE_MESSAGE };
  const input = parsed.data;

  // A guest passes: this only refuses a signed-in, suspended account.
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };

  try {
    if (!(await claimLeagueEntrySlot())) return { ok: false, error: SLOW_DOWN_MESSAGE };
    if (!(await claimLeagueLoadSlot(input.sleeperLeagueId)) && !(await countedAsUser())) {
      return { ok: false, error: SLOW_DOWN_MESSAGE };
    }

    const league = await loadCalculatorLeague(input.sleeperLeagueId);
    if (!league) return { ok: false, error: STALE_ROSTERS_MESSAGE };
    if (!league.format) return { ok: false, error: NO_FORMAT_MESSAGE };

    const mine = league.teams.find((t) => t.rosterId === input.myRosterId);
    const theirs = league.teams.find((t) => t.rosterId === input.theirRosterId);
    // Each asset is checked against the roster it comes FROM.
    const a = theirs ? resolveSide(input.incoming, theirs) : null;
    const b = mine ? resolveSide(input.outgoing, mine) : null;
    if (!mine || !theirs || !a || !b) return { ok: false, error: STALE_ROSTERS_MESSAGE };

    if (!(await claimSignalCheckRunSlot())) return { ok: false, error: SLOW_DOWN_MESSAGE };

    const result = await analyzeLeagueTrade({
      formatSlug: league.format.slug,
      sides: { a: a.assets, b: b.assets },
    });
    if (!result.ok) return result;

    // The view's sides keep no team label: the verdict is written as Side A and
    // Side B, and teamNames says which is which, as on Trade Ideas.
    return {
      ...result,
      assetMeta: { a: a.meta, b: b.meta },
      teamNames: { a: mine.teamName, b: theirs.teamName },
    };
  } catch (err) {
    console.error("[signal-check league] analysis failed", err);
    return { ok: false, error: FAILED_MESSAGE };
  }
}
