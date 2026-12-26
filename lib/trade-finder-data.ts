/**
 * Everything Trade Finder needs about one league, read once.
 *
 * The engine is pure and knows nothing about Postgres. This is the seam: it
 * gathers rosters, values, projections, picks, ages, and the Contender /
 * Rebuilder call, shapes them into the engine's plain input, and stops.
 *
 * READS ONLY, AND NEVER SYNCS. Every table here is one the league deep view has
 * already filled. A league nobody has opened comes back null, and the surface
 * says so rather than starting a Sleeper pull behind a button press that the
 * reader thought was a search.
 *
 * FORMAT IS THE LEAGUE'S, NOT THE READER'S. This sits under a league view, so it
 * goes through resolveLeagueContext like every other surface there: the format
 * comes from the league's own Sleeper scoring and the global format toggle is
 * ignored. Source stays the reader's, and picks follow lib/pick-pricing.ts.
 *
 * WHY THE PROJECTION WINDOW IS SHORT
 *   Lineup impact is measured over the next few weeks rather than the whole
 *   remaining season. Two reasons, one honest and one practical. A trade's
 *   effect on your lineup is a question about the roster you have now, and
 *   sixteen weeks of projections for a player who will be waived in three is
 *   false precision. And the row count is the one thing here that scales with
 *   the season: a full slate for a twelve-team league is several thousand rows,
 *   most of which would be averaged into the same number the short window
 *   produces.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import { getNflState, type SleeperLeague } from "@/lib/sleeper";
import { resolveCurrentWeek } from "@/lib/league-matchups";
import { liveWeekFromKickoffs, loadLastKickoffByWeek } from "@/lib/nfl-week";
import type { TradeSeasonGate } from "@/lib/trade-finder/season-gate";
import { leagueTradeGate } from "@/lib/trade-finder/league-gate";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { buildPickPositionResolver, NO_PICK_POSITIONS } from "@/lib/league-pick-position";
import { loadPickPricing, pickPrice, placePick, pricesAnyPick } from "@/lib/pick-pricing";
import { formatPickLabel } from "@/lib/trade-ideas/pick-label";
import { loadLeagueTeamCards, type TeamCardData } from "@/lib/league-view-data";
import { loadPowerPulseView } from "@/lib/league-power-pulse-data";
import { chopWeekFor, pulseSnapshotFor } from "@/lib/trade-finder/pulse";
import { categorizeLeague } from "@/lib/league-category";
import { startingSlots } from "@/lib/power-pulse/lineup";
import { lastLeagueWeek } from "@/lib/power-pulse/simulate";
import { DEFAULT_PLAYOFF_TEAMS, DEFAULT_PLAYOFF_WEEK_START } from "@/lib/power-pulse/playoff-defaults";
import { chopsPerWeek, eliminatedWeek, resolveFinalWeek } from "@/lib/chopped/league";
import { formatTeamLabel } from "@/lib/team-label";
import { type ScoringSettings } from "@/lib/league-scoring";
import { loadAdjustedProjections } from "@/lib/projections/read";
import { computeAgeDecimal } from "@/lib/player-age";
import {
  tradeLeagueKindOf,
  type FinderPick,
  type FinderPlayer,
  type FinderTeam,
  type TradeLeagueKind,
} from "@/lib/trade-finder/types";
import {
  matchViewerRoster,
  type ViewerCandidate,
} from "@/lib/league-viewer";

type AnySupabase =
  | SupabaseClient<Database>
  | Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

/** How many weeks ahead the lineup arithmetic looks. */
const WEEK_HORIZON = 6;

export type TradeFinderLeague = {
  leagueRowId: string;
  sleeperLeagueId: string;
  leagueName: string;
  season: number;
  /** The reader's own roster in this league. Null when we cannot identify them. */
  myRosterId: number | null;
  teams: FinderTeam[];
  startingSlots: string[];
  isDynasty: boolean;
  /** Redraft, dynasty or chopped: what the ranking and the call answer for. */
  leagueKind: TradeLeagueKind;
  /** Whether suggestions still make sense. Absent reads as open. */
  seasonGate?: TradeSeasonGate;
  /** The reader's team has no games left this season. See inferStrategy. */
  seasonDone?: boolean;
  /** False when Sleeper has no playoff start week. Absent reads as true. */
  hasPlayoffs?: boolean;
  /** Rosters with no title left to play for. Empty in a league with no playoffs. */
  outRosterIds?: number[];
  /**
   * The league's season is over. No projection or Power Pulse figure is carried
   * (team.pulse, status, pulse rank and projPoints are null), so deals are
   * searched and ranked on value alone.
   */
  seasonComplete?: boolean;
  /**
   * The weeks every lineup figure for a deal is averaged over, on the card and
   * in the evaluation alike. Absent once the season is over.
   */
  lineupWindow?: { fromWeek: number; toWeek: number };
  allowPicks: boolean;
  formatDisplay: string;
  sourceDisplay: string;
  /** Set when picks are valued by a different source than the players. */
  /** Set when some pick here is priced by another source than the reader's. */
  pickSourceDisplay: string | null;
  /** The reader's source prices some picks here, just not every one. */
  pickSourcePartial?: boolean;
  /** Keys of the picks that source priced. */
  substitutedPickKeys?: string[];
  /** Top player value in this format and source, for the consolidation curve. */
  poolMax: number | null;
  /** The Sleeper league object, for the Signal Check grade. */
  sleeperLeague: SleeperLeague;
};

/** How the caller knows which roster belongs to the reader. */
export type RosterIdentity = {
  sleeperUserId?: string | null;
  username?: string | null;
  rosterId?: number | null;
};

function asStringArray(value: Json | null | undefined): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (v): v is string => typeof v === "string" && v.length > 0 && v !== "0",
  );
}

/**
 * Average ADJUSTED projected points per week for each player, in this
 * league's scoring.
 *
 * Routed through lib/projections/read.ts loadAdjustedProjections rather than
 * scored straight off the raw Sleeper column, so a suggested package is
 * priced with the same opponent-strength, reliability, availability and
 * injury adjustments lib/trade-impact/evaluate.ts already runs through its
 * Monte Carlo for the impact verdict on this same page. Before this, the two
 * numbers on one screen came from two different models.
 *
 * Averaged over the weeks that actually carried a projection rather than over
 * the window length, so a bye inside the window does not read as a week the
 * player was projected to score nothing. A player with no rows at all comes
 * back absent, and the engine treats that as unknown rather than as zero.
 *
 * Each player's Sleeper injury_status rides in with the birth dates (see
 * loadPlayerFacts), so an injured player is discounted here exactly as the
 * evaluation under the card discounts him. The card and the evaluation share
 * this one figure: lib/trade-impact/evaluate.ts reads the lineup change off
 * these same projections rather than building a second one.
 */
async function loadProjectedPoints(
  supabase: AnySupabase,
  playerIds: string[],
  season: number,
  fromWeek: number,
  toWeek: number,
  scoring: ScoringSettings,
  positionByPlayer: Map<string, string>,
  currentWeek: number,
  injuryByPlayer: Map<string, string | null>,
): Promise<Map<string, number>> {
  if (playerIds.length === 0) return new Map();

  const { byPlayer } = await loadAdjustedProjections({
    supabase,
    playerIds,
    season,
    fromWeek,
    toWeek,
    scoringSettings: scoring,
    positionByPlayer,
    injuryByPlayer,
    currentWeek,
  });

  const out = new Map<string, number>();
  for (const [playerId, summary] of byPlayer) {
    if (summary.perWeek !== null) out.set(playerId, summary.perWeek);
  }
  return out;
}

/**
 * Birth dates and injury status for the rostered players: age for the engine,
 * injury status for the projection discount, the same Sleeper field the
 * evaluation reads (lib/power-pulse/load.ts loadPlayers).
 */
async function loadPlayerFacts(
  supabase: AnySupabase,
  playerIds: string[],
): Promise<{ ages: Map<string, number>; injuries: Map<string, string | null> }> {
  const ages = new Map<string, number>();
  const injuries = new Map<string, string | null>();
  const CHUNK = 300;
  for (let i = 0; i < playerIds.length; i += CHUNK) {
    const chunk = playerIds.slice(i, i + CHUNK);
    const { data, error } = await supabase
      .from("players")
      .select("id, birth_date, injury_status:metadata->sleeper->>injury_status")
      .in("id", chunk);
    if (error) throw new Error(`players ages: ${error.message}`);
    for (const row of data ?? []) {
      const age = computeAgeDecimal(row.birth_date);
      if (age !== null) ages.set(row.id, age);
      const status = (row as { injury_status?: unknown }).injury_status;
      injuries.set(row.id, typeof status === "string" && status.length > 0 ? status : null);
    }
  }
  return { ages, injuries };
}

/**
 * The most valuable player in this format and source.
 *
 * The consolidation curve needs a yardstick for "how big is this asset in the
 * grand scheme". Taken from the pool rather than from the league, because a
 * league where nobody happens to own an elite player would otherwise grade its
 * best available body as though it were one.
 */
async function loadPoolMax(
  supabase: AnySupabase,
  formatConfigId: string,
  source: string,
): Promise<number | null> {
  const { data, error } = await supabase
    .from("player_value_trends")
    .select("current_value")
    .eq("format_config_id", formatConfigId)
    .eq("source", source)
    .order("current_value", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`player_value_trends pool max: ${error.message}`);
  const value = data?.current_value;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Which roster belongs to the reader, from whatever the caller knows.
 *
 * Delegates to `matchViewerRoster`, which is the one implementation of this
 * precedence (explicit roster, then Sleeper user id, then co-owner id, then
 * display name). It used to be hand-rolled here, agreeing with the canonical
 * rule by coincidence and with a comment that already named it as canonical.
 */
function resolveMyRosterId(
  teams: TeamCardData[],
  identity: RosterIdentity,
  ownerByRoster: Map<number, string[]>,
): number | null {
  const candidates: ViewerCandidate[] = teams.map((t) => {
    const owners = ownerByRoster.get(t.sleeperRosterId) ?? [];
    return {
      sleeperRosterId: t.sleeperRosterId,
      ownerSleeperUsername: t.ownerSleeperUsername,
      // The first entry is rosters.owner_user_id, the rest are co_owners.
      ownerSleeperUserId: owners[0] ?? null,
      coOwnerIds: owners.slice(1),
      // Matched as names only, so they need not line up with the ids above.
      coOwnerUsernames: t.coOwnerUsernames,
    };
  });
  return matchViewerRoster(
    candidates,
    identity.username,
    identity.rosterId,
    identity.sleeperUserId,
  );
}

/**
 * Load one league into engine input.
 *
 * Returns null when the league has not been synced, when no source covers its
 * format, or when there are fewer than two rosters to trade between. Each of
 * those is a real state the surfaces render differently, so none of them throws.
 */
/** Each season's kickoff calendar, shared by the leagues one request loads. */
export type KickoffCache = Map<number, ReturnType<typeof loadLastKickoffByWeek>>;

export async function loadTradeFinderLeague(
  supabase: AnySupabase,
  params: {
    sleeperLeagueId: string;
    sourceSlug: string | null;
    identity: RosterIdentity;
    /** Pass one map to every load in a request that reads several leagues. */
    kickoffs?: KickoffCache;
  },
): Promise<TradeFinderLeague | null> {
  const { data: league, error: leagueError } = await supabase
    .from("leagues")
    .select(
      "id, sleeper_league_id, name, season, status, total_rosters, roster_positions, scoring_settings, metadata",
    )
    .eq("sleeper_league_id", params.sleeperLeagueId)
    .maybeSingle();
  // A failed read is not "this league is not synced". Thrown, so the surface
  // shows an error rather than telling the reader to go sync a league that is
  // already there.
  if (leagueError) throw new Error(`trade finder: league read failed: ${leagueError.message}`);
  if (!league) return null;

  const sleeperLeague = (league.metadata ?? {}) as unknown as SleeperLeague;
  const context = await resolveLeagueContext(
    supabase as SupabaseClient<Database>,
    sleeperLeague,
    params.sourceSlug,
  );
  if (context.coverage === "none" || !context.formatConfigId) return null;

  const season = Number(league.season);
  const isDynasty = context.derived.league_type === "dynasty";

  // Pick prices need only the format, so they are fetched alongside the rosters
  // rather than waiting behind them with the reads that need player ids.
  const [cards, pulseView, rosterRows, pickPricing, poolMax, pickPositions] = await Promise.all([
    loadLeagueTeamCards(
      supabase,
      league.id,
      context.formatConfigId,
      context.sourceSlug,
      league.season != null ? String(league.season) : null,
      league.status ?? null,
      isDynasty,
    ),
    loadPowerPulseView(
      supabase,
      league.id,
      season,
      context.formatConfigId,
      context.sourceSlug,
    ),
    supabase
      .from("rosters")
      .select(
        "sleeper_roster_id, owner_user_id, co_owners, reserve_ids, taxi_ids, eliminated:metadata->settings->eliminated",
      )
      .eq("league_id", league.id),
    isDynasty ? loadPickPricing(context.formatConfigId, context.sourceSlug) : null,
    loadPoolMax(supabase, context.formatConfigId, context.sourceSlug),
    isDynasty
      ? buildPickPositionResolver(supabase as SupabaseClient<Database>, league.id)
      : Promise.resolve(NO_PICK_POSITIONS),
  ]);

  if (cards.length < 2) return null;
  // Without the roster rows nobody owns anything and every IR player looks
  // startable, which is a confident wrong answer rather than an empty one.
  if (rosterRows.error) {
    throw new Error(`trade finder: roster read failed: ${rosterRows.error.message}`);
  }

  // Owner AND co-owners. A co-owner is an owner for the purpose of "which team
  // is mine", and omitting them found a co-owner's team on the league overview
  // and not here. lib/league-viewer.ts matchViewerRoster is the canonical rule.
  const ownerByRoster = new Map<number, string[]>();
  const inactiveByRoster = new Map<number, Set<string>>();
  for (const row of rosterRows.data ?? []) {
    const rosterId = Number(row.sleeper_roster_id);
    const owners = [
      row.owner_user_id,
      ...(Array.isArray(row.co_owners) ? row.co_owners : []),
    ].filter((id): id is string => typeof id === "string" && id.length > 0);
    ownerByRoster.set(rosterId, owners);
    inactiveByRoster.set(
      rosterId,
      new Set([...asStringArray(row.reserve_ids), ...asStringArray(row.taxi_ids)]),
    );
  }

  const myRosterId = resolveMyRosterId(cards, params.identity, ownerByRoster);

  // Everyone rostered anywhere in the league, resolved once.
  const allPlayerIds = new Set<string>();
  const positionByPlayer = new Map<string, string>();
  for (const card of cards) {
    for (const p of card.players) {
      allPlayerIds.add(p.id);
      positionByPlayer.set(p.id, p.position);
    }
  }
  const playerIds = [...allPlayerIds];

  // For the injury multiplier's week-to-week discount, matching how
  // lib/league-power-pulse.ts resolves the same value: Sleeper's own NFL
  // state clamped into the league's regular season, so the preseason and
  // offseason both resolve to week 1 rather than an empty remaining slate.
  //
  // The player facts (ages and injury status) start first and run alongside
  // the NFL state, because the projection read needs the injury map.
  const factsPromise = loadPlayerFacts(supabase, playerIds);
  const [nflState, facts] = await Promise.all([getNflState(), factsPromise]);
  const rawPlayoffWeekStart = Number(sleeperLeague.settings?.playoff_week_start);
  const playoffWeekStart =
    Number.isFinite(rawPlayoffWeekStart) && rawPlayoffWeekStart > 0
      ? rawPlayoffWeekStart
      : DEFAULT_PLAYOFF_WEEK_START;
  const currentWeek = resolveCurrentWeek(nflState, season, playoffWeekStart);
  // Unknown week (Sleeper's NFL state did not answer): a failure, not week 1.
  if (currentWeek === null) throw new Error("trade finder: NFL week unknown, Sleeper state did not answer");
  const ages = facts.ages;

  // The season gate. The stored calendar decides the week, Sleeper's answer
  // above is the fallback, and neither is clamped to the regular season.
  let kickoffs = params.kickoffs?.get(season);
  if (!kickoffs) {
    kickoffs = loadLastKickoffByWeek(supabase as SupabaseClient<Database>, season);
    params.kickoffs?.set(season, kickoffs);
  }
  const gateWeek = liveWeekFromKickoffs(await kickoffs, Date.now()) ?? currentWeek;
  const leagueKind = tradeLeagueKindOf(categorizeLeague(sleeperLeague), isDynasty);
  const { gate: seasonGate, seasonComplete } = leagueTradeGate({
    sleeperLeague,
    status: league.status,
    isDynasty,
    rosters: (rosterRows.data ?? []).map((row) => ({
      sleeperRosterId: Number(row.sleeper_roster_id),
      eliminated: (row as { eliminated?: unknown }).eliminated,
    })),
    myRosterId,
    week: gateWeek,
  });
  // The rule loadLeague uses: no playoff start week means no playoffs, so a
  // stored bracket status says nothing about these teams.
  const hasPlayoffs = Number(sleeperLeague.settings?.playoff_week_start) > 0;
  const outRosterIds = (hasPlayoffs ? (pulseView?.teams ?? []) : [])
    .filter((t) => ["eliminated", "missed", "champion"].includes(t.playoff?.status ?? ""))
    .map((t) => t.sleeperRosterId);
  const seasonDone = seasonComplete || (myRosterId !== null && outRosterIds.includes(myRosterId));

  // The projection window starts at the first week a trade made today could
  // affect: the current week, or the week after the last one Power Pulse scored
  // when that is later. It stops at the league's own last week, and there is no
  // window once that week is behind: a week the league never plays is not
  // averaged in.
  const fromWeek = Math.max(currentWeek, pulseView ? pulseView.throughWeek + 1 : 1);
  const eliminated = (rosterRows.data ?? []).map((row) =>
    eliminatedWeek({ eliminated: (row as { eliminated?: unknown }).eliminated as number | null }),
  );
  const settings = (sleeperLeague.settings ?? {}) as Record<string, unknown>;
  const positive = (v: unknown) => (Number(v) > 0 ? Number(v) : undefined);
  let lastPairedWeek: number | undefined;
  if (!hasPlayoffs && leagueKind !== "chopped") {
    const { data, error } = await supabase
      .from("league_matchups")
      .select("week")
      .eq("league_id", league.id)
      .eq("season", season)
      .not("matchup_id", "is", null)
      .order("week", { ascending: false })
      .limit(1);
    if (error) throw new Error(`trade finder: schedule read failed: ${error.message}`);
    lastPairedWeek = data?.[0] ? Number(data[0].week) : undefined;
  }
  const lastWeek =
    leagueKind === "chopped"
      ? resolveFinalWeek(currentWeek, eliminated.filter((w) => w === null).length, chopsPerWeek(eliminated))
          .finalWeek
      : lastLeagueWeek(
          {
            playoffWeekStart,
            playoffTeams: positive(settings.playoff_teams) ?? DEFAULT_PLAYOFF_TEAMS,
            playoffRoundType: Number(settings.playoff_round_type) || 0,
            hasPlayoffs,
          },
          cards.length,
          lastPairedWeek,
        );
  const lineupWindow =
    seasonComplete || fromWeek > lastWeek
      ? undefined
      : { fromWeek, toWeek: Math.min(fromWeek + WEEK_HORIZON - 1, lastWeek) };

  // A finished season has no weeks left to project, and its Power Pulse figures
  // describe games already played (owner rule 2026-12-22). Dynasty and keeper
  // leagues keep trading, on value alone.
  const projected = !lineupWindow
    ? new Map<string, number>()
    : await loadProjectedPoints(
        supabase,
        playerIds,
        season,
        lineupWindow.fromWeek,
        lineupWindow.toWeek,
        (league.scoring_settings ?? {}) as ScoringSettings,
        positionByPlayer,
        currentWeek,
        facts.injuries,
      );

  const pulseByRoster = new Map(
    (pulseView?.teams ?? []).map((t) => [t.sleeperRosterId, t]),
  );

  // Every team's weekly means and spreads, indexed once. The sensitivity of a
  // matchup needs both sides of it, and rebuilding this per team would be the
  // same walk twelve times over.
  const weeklyByRoster = new Map<number, Map<number, { mean: number; sigma: number }>>();
  for (const t of pulseView?.teams ?? []) {
    const byWeek = new Map<number, { mean: number; sigma: number }>();
    for (const week of t.weekly) byWeek.set(week.week, { mean: week.mean, sigma: week.sigma });
    weeklyByRoster.set(t.sleeperRosterId, byWeek);
  }

  /** Picks the reader's source could not price, and who priced them instead. */
  const substitutedPickKeys: string[] = [];
  let substitute: string | null = null;

  const teams: FinderTeam[] = cards.map((card) => {
    const inactive = inactiveByRoster.get(card.sleeperRosterId) ?? new Set<string>();
    const stored = pulseByRoster.get(card.sleeperRosterId) ?? null;
    const pulse = seasonComplete ? null : stored;

    const players: FinderPlayer[] = card.players.map((p) => {
      const trend = card.trends[p.id];
      const value = trend ? Number(trend.current_value) : 0;
      const projPoints = projected.get(p.id);
      return {
        playerId: p.id,
        sleeperId: p.sleeper_id,
        name: p.full_name,
        position: (p.position ?? "").toUpperCase(),
        team: p.team,
        value,
        hasValue: Boolean(trend) && value > 0,
        age: ages.get(p.id) ?? null,
        projPoints: projPoints === undefined ? null : projPoints,
        isInactive: inactive.has(p.sleeper_id),
      };
    });

    const picks: FinderPick[] = isDynasty
      ? card.draftPicks.map((pick) => {
          const originalRosterId = Number(pick.original_roster_id);
          // A roster's own future picks carry no slot, and defaulting them all
          // to "mid" would price a contender's 1st and a bottom team's 1st the
          // same, so the pick's ORIGINAL team is placed (lib/pick-pricing.ts).
          const { pickPosition, positionEstimated } = placePick(
            pick.pick_position,
            pickPositions.resolve(originalRosterId, Number(pick.season)),
          );
          const price = pickPricing
            ? pickPrice(pickPricing, Number(pick.season), Number(pick.round), pickPosition)
            : null;
          const value = price?.value ?? 0;
          const key = `pick:${pick.season}:${pick.round}:${originalRosterId}`;
          if (price?.substitute) {
            substitute = price.substitute.display;
            substitutedPickKeys.push(key);
          }
          // Who it came from, in the same preference order the team card uses:
          // handle, then team name. Both read off the card, which already
          // carries the whole league's lookup for exactly this purpose.
          const isOwnPick = originalRosterId === card.sleeperRosterId;
          const shape = {
            season: Number(pick.season),
            round: Number(pick.round),
            pickPosition,
            originalRosterId,
            isOwnPick,
            originalOwnerHandle: isOwnPick
              ? null
              : (card.rosterIdToOwnerUsername[originalRosterId] ?? null),
            originalTeamName: isOwnPick
              ? null
              : (card.rosterIdToTeamName[originalRosterId] ?? null),
          };
          return {
            // Keyed on the ORIGINAL roster, not on season and round. A roster in
            // a real league holds nine different 2027 1sts; without this they
            // are one asset with one value and eight of them cannot be traded.
            key,
            ...shape,
            // A published draft order is a fact. A projected finish is not, and
            // the label says which one answered.
            positionEstimated,
            label: formatPickLabel(shape),
            value,
            hasValue: value > 0,
          };
        })
      : [];

    return {
      rosterId: card.sleeperRosterId,
      // Paired here rather than in the engine, because every suggestion the
      // engine writes drops this straight into a sentence and a bare team name
      // is the half that goes stale.
      teamName: formatTeamLabel({
        teamName: card.teamName,
        username: card.ownerSleeperUsername,
        sleeperRosterId: card.sleeperRosterId,
      }),
      ownerHandle: card.ownerSleeperUsername,
      statusKey: pulse?.status?.key ?? null,
      // The prose form, because every consumer of this field puts it after an
      // indefinite article ("they read as a ___"). "a Bubble" is not a sentence
      // and "a Bubble team" is. The tag itself renders from `status` directly.
      statusLabel: pulse?.status?.phrase ?? null,
      pulseRank: pulse?.pulseRank ?? null,
      // Value rank is about rosters and values, so it is still true afterwards.
      valueRank: stored?.valueRank ?? null,
      // Null rather than a zeroed object on a league Power Pulse has not
      // scored. The engine leans on this to decide how much a deal is worth
      // to THIS team, and a fabricated zero would tell it every trade is
      // worth nothing on the field.
      // Power Pulse's own season figures ride along as the "before" every
      // trade surface prints: a card and the evaluation under it start from
      // the number Power Pulse shows, and a trade supplies only the change.
      pulse: pulse
        ? {
            ...pulseSnapshotFor(pulse.weekly, weeklyByRoster),
            projectedWins: pulse.projectedWins,
            playoffOdds: pulse.playoffOdds,
            titleOdds: pulse.titleOdds,
            chopOdds: pulse.chopped ? pulse.chopOddsThisWeek : null,
            chopWeek: pulse.chopped ? chopWeekFor(card.sleeperRosterId, weeklyByRoster) : null,
          }
        : null,
      players,
      picks,
    };
  });

  return {
    leagueRowId: league.id,
    sleeperLeagueId: league.sleeper_league_id,
    leagueName: league.name,
    season,
    myRosterId,
    teams,
    startingSlots: startingSlots(asStringArray(league.roster_positions)),
    isDynasty,
    leagueKind,
    seasonGate,
    seasonDone,
    seasonComplete,
    hasPlayoffs,
    outRosterIds,
    lineupWindow,
    allowPicks: isDynasty,
    formatDisplay: context.formatDisplay,
    sourceDisplay: context.sourceDisplay,
    pickSourceDisplay: substitute,
    ...(substitute && pickPricing
      ? { pickSourcePartial: pricesAnyPick(pickPricing), substitutedPickKeys }
      : {}),
    poolMax,
    sleeperLeague,
  };
}

export const TRADE_FINDER_DATA_LIMITS = { WEEK_HORIZON };
