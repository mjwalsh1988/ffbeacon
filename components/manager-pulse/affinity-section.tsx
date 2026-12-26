/**
 * Section 6.4: who they like.
 *
 * Three findings that used to be three stacked tables, one under another, each
 * with its own heading and its own column rules, so the section read as a
 * filing cabinet rather than as an answer. They are three views of one
 * question, so they share one visual system:
 *
 *   Favorites  player tiles, led by how many league-seasons they rostered him
 *   Avoids      the same tile, led by how widely rostered he is everywhere else
 *   Repeats     a ranked bar chart, because it is one name and one count
 *
 * WHY A TILE AND NOT A TABLE. The old build rendered every player twice, a
 * table row from `sm` and a stacked card below it, from the same data. One
 * tile that works at every width replaces both, and the tile can carry the
 * thing a table row could not: the manager's own exposure drawn against how
 * commonly that player is rostered everywhere else, which is the entire point
 * of the finding and was previously two numbers a reader had to divide in
 * their head.
 *
 * The numbers are still available as a table. `ChartFigure` puts one behind a
 * disclosure under every chart on this site, and the same contract applies
 * here: a sighted keyboard reader and a screen reader both get the figures,
 * not just the picture.
 */

import { ChartFigure, DataTable, Th, Td } from "@/components/chart-kit";
import {
  POSITION_BADGE,
  POSITION_BADGE_FALLBACK,
  positionColorKey,
} from "@/lib/on-the-clock/position-colors";
import { SectionFrame } from "./section-frame";
import { RankedBars } from "./charts";
import type { RankedBarRow } from "./charts";
import { formatPercent, formatSample } from "./format";
import { DEFAULT_MANAGER_PULSE_SETTINGS } from "@/lib/manager-pulse/default-settings";
import type { ManagerAffinity, PlayerExposure, RepeatDraftEntry } from "@/lib/manager-pulse/types";

const SMALL_NUMBERS = [
  "no",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];

/**
 * What the avoid list needed, in words, from the values stored on the report.
 * The sample report stores none, so it reads the code defaults.
 */
function avoidRule(affinity: ManagerAffinity): { leagueSeasons: string; seasons: string } {
  const { samples } = DEFAULT_MANAGER_PULSE_SETTINGS;
  const leagueSeasons = affinity.avoidsMinLeagueSeasons ?? samples.minAvoidLeagueSeasons;
  const seasons = affinity.avoidsMinSeasons ?? samples.minAvoidSeasons;
  return {
    leagueSeasons: `at least ${leagueSeasons} league-season${leagueSeasons === 1 ? "" : "s"}`,
    seasons: `${SMALL_NUMBERS[seasons] ?? seasons} season${seasons === 1 ? "" : "s"}`,
  };
}

/**
 * When the avoids' league shares were counted. Named, never "this season": from
 * March the newest season has too few leagues and the one before it is used.
 */
function countedIn(season: number | null | undefined): string {
  return season ? `in the ${season} season` : "in the latest season we have";
}

/** A share of teams, never "0%" for a player some team does have. */
function formatTeamShare(rate: number): string {
  return rate > 0 && rate < 0.005 ? "Under 1%" : formatPercent(rate);
}

export function AffinitySection({
  affinity,
  isSample,
}: {
  affinity: ManagerAffinity;
  /** True on the guest sample report. Prefixes each table's caption with a
   *  disclaimer, since a `<caption>` is the first thing announced on
   *  entering table navigation, the strongest fence a table can carry. */
  isSample?: boolean;
}) {
  const rule = avoidRule(affinity);

  return (
    <SectionFrame id="affinity" title="Who they like" accent="cyan" isSample={isSample}>
      {/* THE SAMPLE NOUN IS "PLAYER", NOT "LEAGUE-SEASON".
          `favouritesSampleSize` is `totals.size`: the count of distinct
          players this manager has any exposure to at all. Labeled
          league-seasons it read as "over 391 league-seasons" on a manager the
          same page says has 60. `avoidsSampleSize` below is the same shape:
          candidate players considered. */}
      <PlayerFigure
        title="Favorites"
        description="The players they have rostered most often, with early picks and trades counting for more."
        players={affinity.favourites}
        sampleSize={affinity.favouritesSampleSize}
        sampleNoun="player"
        emptyReason="Not enough exposure yet to name a favorite."
        variant="favorite"
        isSample={isSample}
      />

      <PlayerFigure
        title="Avoids"
        description={`Widely rostered players this manager has not had in the seasons this report covers. A player is listed only after ${rule.leagueSeasons} and ${rule.seasons} in the NFL with this manager playing.`}
        players={affinity.avoids}
        sampleSize={affinity.avoidsSampleSize}
        sampleNoun="candidate player"
        emptyReason={`No avoids to show. This list needs every league read, and ${rule.leagueSeasons} across ${rule.seasons}.`}
        variant="avoid"
        season={affinity.avoidsSeason}
        isSample={isSample}
      />

      <RepeatDrafts entries={affinity.repeatDrafts} sampleSize={affinity.repeatDraftsSampleSize} />
    </SectionFrame>
  );
}

/* ------------------------------------------------------------------ tiles */

/**
 * One player, as a tile.
 *
 * The lead figure differs by variant, because the two findings lead with
 * different evidence. A favorite leads with how many league-seasons THIS
 * manager rostered him, which is the unusual thing about it. An avoid leads
 * with the league-wide rate, because the manager's own count is zero by
 * definition and printing a zero as the headline of a card says nothing.
 *
 * The bar underneath is the comparison, and it is `aria-hidden`: both numbers
 * it draws are stated in the sentence below it.
 */
function PlayerTile({
  player,
  variant,
  season,
  maxSeasons,
}: {
  player: PlayerExposure;
  variant: "favorite" | "avoid";
  season?: number | null;
  /** The largest league-season count in this list, so the bars are comparable. */
  maxSeasons: number;
}) {
  const colorKey = positionColorKey(player.position);
  const badgeClass = colorKey ? POSITION_BADGE[colorKey] : POSITION_BADGE_FALLBACK;

  const leadValue =
    variant === "favorite"
      ? String(player.leagueSeasonsRostered)
      : formatPercent(player.leagueWideRosterRate);
  const leadLabel = variant === "favorite" ? "league-seasons" : "of leagues";

  const theirShare = maxSeasons > 0 ? player.leagueSeasonsRostered / maxSeasons : 0;

  return (
    <li className="border-t border-line-soft py-4 transition-colors first:border-t-0">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {/* WRAPPED, NEVER TRUNCATED. "TreVeyon Hen..." is not a player a
              reader can identify, and the name is the whole row. */}
          <p className="line-clamp-2 break-words text-sm font-semibold text-ink">
            {player.name}
          </p>
          <p className="mt-1">
            <span
              className={`inline-block px-1.5 py-0.5 text-xs font-bold ${badgeClass}`}
            >
              {player.position ?? (
                <>
                  {"--"}
                  <span className="sr-only"> Position not known</span>
                </>
              )}
            </span>
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p
            className={`font-mono text-3xl font-extrabold leading-none tabular-nums ${
              variant === "favorite" ? "text-accent" : "text-ink"
            }`}
          >
            {leadValue}
          </p>
          <p className="ss-label mt-1 text-ink-subtle">{leadLabel}</p>
        </div>
      </div>

      {variant === "favorite" && (
        <span
          aria-hidden="true"
          className="mt-2 block h-1.5 w-full overflow-hidden bg-wash"
        >
          <span
            className="block h-full bg-violet"
            style={{ width: `${Math.max(4, Math.round(theirShare * 100))}%` }}
          />
        </span>
      )}

      <p className="mt-2 text-xs leading-relaxed text-ink-muted">
        {variant === "favorite"
          ? `Rostered in ${player.leagueSeasonsRostered} league-season${player.leagueSeasonsRostered === 1 ? "" : "s"}. ${formatTeamShare(player.leagueWideRosterRate)} of all teams on FF Beacon have ${player.position === "DEF" ? "them" : "him"}.`
          : `Rostered in ${formatPercent(player.leagueWideRosterRate)} of the leagues we counted ${countedIn(season)}, and not on this manager's teams in the seasons covered.`}
      </p>
    </li>
  );
}

function PlayerFigure({
  title,
  description,
  players,
  sampleSize,
  sampleNoun,
  emptyReason,
  variant,
  season,
  isSample,
}: {
  title: string;
  description: string;
  players: PlayerExposure[];
  sampleSize: number;
  sampleNoun: string;
  emptyReason: string;
  variant: "favorite" | "avoid";
  /** The season an avoid's league share was counted in. */
  season?: number | null;
  isSample?: boolean;
}) {
  const sampleNote = formatSample(sampleSize, sampleNoun);

  if (players.length === 0) {
    return (
      <div className="border-t border-line p-4">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{description}</p>
        <p className="mt-2 text-sm text-ink-muted">{emptyReason}</p>
      </div>
    );
  }

  const maxSeasons = Math.max(...players.map((p) => p.leagueSeasonsRostered), 0);
  const lead = players[0];

  const summary =
    variant === "favorite"
      ? `${title}: ${lead.name} leads, rostered in ${lead.leagueSeasonsRostered} of this manager's league-seasons. ${formatTeamShare(lead.leagueWideRosterRate)} of all teams on FF Beacon have the player. ${players.length} ${players.length === 1 ? "player" : "players"} listed.`
      : `${title}: ${lead.name} leads, rostered in ${formatPercent(lead.leagueWideRosterRate)} of the leagues we counted ${countedIn(season)} and not on this manager's teams in the seasons covered. ${players.length} ${players.length === 1 ? "player" : "players"} listed.`;

  return (
    <ChartFigure
      title={title}
      description={sampleNote ? `${description} Measured ${sampleNote}.` : description}
      summary={summary}
      titleLevel={3}
      tableLabel="View these as a table"
      table={
        <DataTable
          caption={`${isSample ? "Sample data, not a real manager. " : ""}${title}: ${variant === "favorite" ? "player, position, league-seasons rostered, and the share of all teams on FF Beacon that have the player" : `player, position, league-seasons rostered, and the share of leagues counted ${countedIn(season)} that roster the player`}`}
          head={
            <>
              <Th>Player</Th>
              <Th>Position</Th>
              <Th numeric>
                <span aria-hidden="true">Seasons</span>
                <span className="sr-only">League-seasons rostered</span>
              </Th>
              <Th numeric>{variant === "favorite" ? "Share of all teams" : "Share of leagues"}</Th>
            </>
          }
        >
          {players.map((player) => (
            <tr key={player.playerId}>
              <Td>{player.name}</Td>
              <Td>
                {player.position ?? (
                  <>
                    {"--"}
                    <span className="sr-only"> Position not known</span>
                  </>
                )}
              </Td>
              <Td numeric>{player.leagueSeasonsRostered}</Td>
              <Td numeric>
                {variant === "favorite"
                  ? formatTeamShare(player.leagueWideRosterRate)
                  : formatPercent(player.leagueWideRosterRate)}
              </Td>
            </tr>
          ))}
        </DataTable>
      }
    >
      {/* Two across from sm, three from xl. The main column is already narrowed
          by the report rail, so three only fits at the widest layout. */}
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {players.map((player) => (
          <PlayerTile
            key={player.playerId}
            player={player}
            variant={variant}
            season={season}
            maxSeasons={maxSeasons}
          />
        ))}
      </ul>
    </ChartFigure>
  );
}

/* --------------------------------------------------------------- repeats */

/**
 * The same player taken in separate drafts, as a ranked bar chart.
 *
 * One name and one count per row is exactly what a bar chart is for, and the
 * ranking is the finding: the top of this list is the loudest affinity signal
 * in the report. The list is capped on screen with the rest behind a
 * disclosure, because a manager in thirty leagues fills it.
 */
const REPEATS_SHOWN = 8;

function RepeatDrafts({
  entries,
  sampleSize,
}: {
  entries: RepeatDraftEntry[];
  sampleSize: number;
}) {
  const sampleNote = formatSample(sampleSize, "draft");

  if (entries.length === 0) {
    return (
      <div className="border-t border-line p-4">
        <h3 className="text-sm font-semibold text-ink">Drafted more than once</h3>
        <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
          The same player taken in separate drafts, the loudest affinity signal there is.
        </p>
        <p className="mt-2 text-sm text-ink-muted">No player drafted more than once yet.</p>
      </div>
    );
  }

  const toRow = (entry: RepeatDraftEntry, index: number): RankedBarRow => ({
    key: entry.playerId,
    label: entry.name,
    value: entry.timesDrafted,
    display: `${entry.timesDrafted}`,
    lead: index === 0,
    barClass: index === 0 ? "bg-violet" : "bg-ink-subtle",
  });

  const shown = entries.slice(0, REPEATS_SHOWN).map(toRow);
  const rest = entries.slice(REPEATS_SHOWN).map(toRow);
  const lead = entries[0];

  return (
    <ChartFigure
      title="Drafted more than once"
      description={
        sampleNote
          ? `The same player taken in separate drafts, the loudest affinity signal there is. Measured ${sampleNote}.`
          : "The same player taken in separate drafts, the loudest affinity signal there is."
      }
      summary={`${lead.name} has been drafted ${lead.timesDrafted} separate times, more than any other player. ${entries.length} players have been drafted more than once.`}
      titleLevel={3}
      tableLabel="View these as a table"
      table={
        <DataTable
          caption="Players this manager has taken in more than one draft, and how many drafts each"
          head={
            <>
              <Th>Player</Th>
              <Th numeric>Drafts</Th>
            </>
          }
        >
          {entries.map((entry) => (
            <tr key={entry.playerId}>
              <Td>{entry.name}</Td>
              <Td numeric>{entry.timesDrafted}</Td>
            </tr>
          ))}
        </DataTable>
      }
    >
      <RankedBars rows={shown} labelWidthClass="sm:w-44" />
      {rest.length > 0 && (
        <details className="group mt-2">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-xs font-semibold text-accent transition-colors hover:text-violet-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">
            <span className="group-open:hidden">Show the other {rest.length}</span>
            <span className="hidden group-open:inline">Show fewer</span>
          </summary>
          <div className="mt-2">
            <RankedBars rows={rest} labelWidthClass="sm:w-44" />
          </div>
        </details>
      )}
    </ChartFigure>
  );
}
