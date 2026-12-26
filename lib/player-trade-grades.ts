/**
 * The graded view of a player's trades, for the profile's Trades tab.
 *
 * Grading takes many reads per league and a popular player's trades span many
 * leagues, so the finished grades are kept for a few minutes. They are the
 * public, anonymous result: sides are numbered, nothing about the reader goes
 * in, and the reader's own source is named outside this cache.
 *
 * A result built on any failed read is served but never stored: it is thrown
 * past the cache and caught here, so the next visit tries again.
 *
 * The key carries a five minute time bucket: unstable_cache hands back an
 * expired entry while it rebuilds, so without it the first reader after a quiet
 * spell would get grades hours old.
 *
 * The next data cache stores JSON, so the Maps are kept as entry lists.
 */

import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { CACHE_TAGS, CACHE_TTL } from "@/lib/cache-tags";
import { analyzeLeagueTrades, type LeagueTradeSignalCheck } from "@/lib/league-signal-check";
import { loadPickOutcomes, type PickOutcome, type TradePickOutcomes } from "@/lib/pick-outcomes";
import type { PlayerTrade } from "@/lib/player-trades";
import type { SleeperLeague } from "@/lib/sleeper";

export type PlayerTradeGrades = {
  /** Keyed by transaction id. */
  graded: Map<string, LeagueTradeSignalCheck>;
  pickOutcomes: Map<string, TradePickOutcomes>;
  /** League row ids whose grading failed. */
  failedLeagues: Set<string>;
};

type StoredGrades = {
  graded: Array<[string, LeagueTradeSignalCheck]>;
  pickOutcomes: Array<[string, Array<[string, PickOutcome]>]>;
  failedLeagues: string[];
};

/** Bump when StoredGrades or anything inside it changes shape or meaning. */
const CACHE_VERSION = "v1";

/**
 * Numbered, never named: this page is public and about a player. Set per trade,
 * because the numbers only mean something inside one trade. Sides a and b are
 * in roster order, as lib/player-trades.ts numbers them.
 */
function numberSides(graded: LeagueTradeSignalCheck): LeagueTradeSignalCheck {
  return {
    ...graded,
    view: {
      ...graded.view,
      sides: graded.view.sides.map((s) => ({
        ...s,
        teamLabel: s.side === "a" ? "Team 1" : "Team 2",
      })),
    },
  };
}

async function gradeTrades(trades: PlayerTrade[]): Promise<StoredGrades> {
  const admin = createAdminClient();

  // Group by league so each league is graded in a single batched pass.
  const byLeague = new Map<string, PlayerTrade[]>();
  for (const t of trades) {
    const list = byLeague.get(t.leagueRowId);
    if (list) list.push(t);
    else byLeague.set(t.leagueRowId, [t]);
  }

  // Raw Sleeper league objects (leagues.metadata) drive format derivation.
  const { data: leagueRows, error: leagueError } = await admin
    .from("leagues")
    .select("id, metadata")
    .in("id", Array.from(byLeague.keys()));
  if (leagueError) throw new Error(`leagues read failed: ${leagueError.message}`);
  const metaById = new Map((leagueRows ?? []).map((l) => [l.id, l.metadata]));

  const out: StoredGrades = { graded: [], pickOutcomes: [], failedLeagues: [] };

  // Grade every league group. A single failing league never blocks the others.
  await Promise.all(
    Array.from(byLeague.entries()).map(async ([leagueRowId, group]) => {
      const meta = metaById.get(leagueRowId);
      if (!meta) return;
      try {
        const analysis = await analyzeLeagueTrades(admin, {
          sleeperLeague: meta as unknown as SleeperLeague,
          trades: group.map((t) => ({
            sleeperTransactionId: t.transactionId,
            adds: t.raw.adds,
            draftPicks: t.raw.draftPicks,
            createdAtSleeper: t.createdAtSleeper,
          })),
          rosterLabels: {},
          leagueRowId,
          throwOnReadError: true,
        });
        for (const [txId, graded] of analysis.results) {
          out.graded.push([txId, numberSides(graded)]);
        }
      } catch (err) {
        out.failedLeagues.push(leagueRowId);
        console.error("[player trades] league grade failed", leagueRowId, err);
      }
      // Graded or not, a used pick says what it became. It reports its own
      // failed reads in words and never throws.
      const outcomes = await loadPickOutcomes(admin, {
        leagueRowId,
        trades: group.map((t) => ({
          sleeperTransactionId: t.transactionId,
          createdAtSleeper: t.createdAtSleeper,
          draftPicks: t.raw.draftPicks,
        })),
      });
      for (const [txId, map] of outcomes) out.pickOutcomes.push([txId, Array.from(map)]);
    }),
  );
  return out;
}

function hasFailedRead(grades: StoredGrades): boolean {
  return (
    grades.failedLeagues.length > 0 ||
    grades.pickOutcomes.some(([, outcomes]) =>
      outcomes.some(([, o]) => o.kind === "unknown" && o.reason === "read-failed"),
    )
  );
}

class UncachedGrades extends Error {
  constructor(readonly grades: StoredGrades) {
    super("trade grades built on a failed read");
  }
}

export async function loadPlayerTradeGradesCached(
  sleeperId: string,
  trades: PlayerTrade[],
): Promise<PlayerTradeGrades> {
  const bucket = String(Math.floor(Date.now() / (CACHE_TTL.fiveMinutes * 1000)));
  const stored = await unstable_cache(
    async () => {
      const grades = await gradeTrades(trades);
      if (hasFailedRead(grades)) throw new UncachedGrades(grades);
      return grades;
    },
    // The trade ids are in the key, so a newly synced trade is graded at once.
    [
      "player-trade-grades",
      CACHE_VERSION,
      sleeperId,
      trades.map((t) => t.transactionId).join(","),
      bucket,
    ],
    { revalidate: CACHE_TTL.fiveMinutes, tags: [CACHE_TAGS.playerValues, CACHE_TAGS.playerTrades] },
  )().catch((err: unknown) => {
    if (err instanceof UncachedGrades) return err.grades;
    throw err;
  });

  return {
    graded: new Map(stored.graded),
    pickOutcomes: new Map(stored.pickOutcomes.map(([txId, list]) => [txId, new Map(list)])),
    failedLeagues: new Set(stored.failedLeagues),
  };
}
