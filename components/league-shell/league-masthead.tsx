/**
 * LeagueMasthead: the one header block that sits above every League Pulse
 * section, so the league you are looking at is named the same way whether you
 * are on Overview, Teams, Matchups, Power Pulse, Trade Ideas, or Transactions.
 *
 * It carries a kicker line with the league facts, the page's h1 (the league
 * name in ss-display), the action cluster at the right, the roster and scoring
 * makeup as tags (each scoring tag opens its exact numbers), and the provenance line saying when the data last synced and
 * which source and format the values came from.
 *
 * Presentational server component. Every state is written in words, so
 * nothing here is color-only.
 */

import type { ReactNode } from "react";
import { LeagueLogo } from "@/components/league-logo";
import { humanizeLeagueStatus } from "@/lib/league-status";
import type { FormatTag } from "@/lib/league-format-tags";
import type { DraftJobLeague } from "./draft-job";
import type { BracketLeague } from "./read-playoff-bracket";
import { ScoringTagList } from "./scoring-tag-list";

export type LeagueMastheadProps = {
  leagueName: string;
  /** Sleeper's avatar id for this league, from `leagues.metadata->>avatar`.
   *  Decorative: the league name is right beside it. Null renders the same
   *  sized placeholder, so the header never reflows between leagues. */
  avatarId?: string | null;
  season: string | number | null;
  teamCount: number | null;
  status: string | null;
  /** Roster tags from buildLeagueFormatTags (Start N + per-position slots). */
  formatTags: FormatTag[];
  /** Scoring tags from buildLeagueScoringTags. */
  scoringTags: FormatTag[];
  lastUpdatedLabel: string;
  cached: boolean;
  coverage: "exact" | "fallback" | "none";
  sourceDisplay: string;
  formatDisplay: string;
  /** describeDerived(context.derived): the league's structural format in words. */
  derivedLabel: string;
  /** context.fallback?.derivedDisplay, when coverage is "fallback". */
  fallbackDisplay: string | null;
  /** pickSource.display when it differs from the value source, else null. */
  pickSourceDisplay: string | null;
  /**
   * A page that is not one of the league's sections (the review checkout)
   * names itself in the h1, and the league's name drops to the line under it.
   */
  pageTitle?: string;
  pageDescription?: string;
  /** The action cluster, set at the right of the title. */
  actions?: ReactNode;
  /** The reader's own team strip (MastheadTeamSlot). Paints nothing when the
   *  reader has no team here, so it carries its own spacing. */
  team?: ReactNode;
  /** "Mock This League" (./mock-league-entry.tsx), which places itself in the facts
   *  grid. Set by LeagueShell for a dynasty league. It comes after the league facts,
   *  so it pushes none of them down. */
  mockEntry?: ReactNode;
  /**
   * True on a page whose value source is forced (Blueprint, Trade Ideas,
   * Waivers): the reader's header source changes nothing there, so the closest
   * match sentence does not suggest picking another one. Default false.
   */
  sourceIsFixed?: boolean;
  /**
   * True on the Draft page only: the room always prices on the masthead's
   * (forced) source, so the footer says so. Default false.
   */
  namesDraftRoomSource?: boolean;
  /**
   * The league row facts the team slot needs, so it can skip its own leagues
   * read. Read by LeagueShell, never rendered here.
   */
  teamSlotLeague?: { leagueRowId: string; season: number | string | null; leagueType: number };
  /**
   * The stored facts that say where the league's Draft page is linked from
   * (./draft-job.ts). Absent for a league with no draft. Read by LeagueShell,
   * never rendered here.
   */
  draftLeague?: DraftJobLeague;
  /**
   * The stored facts the "Playoff Brackets" entry is decided on
   * (./read-playoff-bracket.ts). Absent for a league with no playoffs. Read by
   * LeagueShell, never rendered here.
   */
  bracketLeague?: BracketLeague;
};

export function LeagueMasthead({
  leagueName,
  pageTitle,
  pageDescription,
  actions,
  team,
  mockEntry,
  avatarId = null,
  season,
  teamCount,
  status,
  formatTags,
  scoringTags,
  lastUpdatedLabel,
  cached,
  coverage,
  sourceDisplay,
  formatDisplay,
  derivedLabel,
  fallbackDisplay,
  pickSourceDisplay,
  sourceIsFixed = false,
  namesDraftRoomSource = false,
}: LeagueMastheadProps) {
  // Roster makeup: Start N + per-position slots. The SF flag is left out here
  // because the SF slot count and the derived format label already say it.
  const startTag = formatTags.find((t) => t.key === "ss") ?? null;
  const positionTags = formatTags.filter((t) => t.key.startsWith("pos-"));
  const rosterTags = startTag ? [startTag, ...positionTags] : positionTags;
  const statusLabel = humanizeLeagueStatus(status);
  const footer = (className: string) => (
    <MetaFooter
      className={className}
      lastUpdatedLabel={lastUpdatedLabel}
      cached={cached}
      coverage={coverage}
      sourceDisplay={sourceDisplay}
      formatDisplay={formatDisplay}
      derivedLabel={derivedLabel}
      fallbackDisplay={fallbackDisplay}
      pickSourceDisplay={pickSourceDisplay}
      sourceIsFixed={sourceIsFixed}
      namesDraftRoomSource={namesDraftRoomSource}
    />
  );

  return (
    <section aria-labelledby="league-masthead-title" >
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <p className="ss-kicker">
            League Pulse / {statusLabel}
            {season != null && <> / {season} season</>}
            {teamCount != null && (
              <>
                {" / "}
                {teamCount} {teamCount === 1 ? "team" : "teams"}
              </>
            )}
          </p>
          {/* The same logo the reader just clicked on a list, at the top of
              what opened. Decorative: the name is the next element. */}
          <div className="mt-2 flex items-center gap-3 sm:gap-4">
            <LeagueLogo avatarId={avatarId} name={leagueName} size={64} />
            <h1
              id="league-masthead-title"
              className="ss-display min-w-0 text-[clamp(48px,6vw,84px)]"
            >
              {pageTitle ?? leagueName}
            </h1>
          </div>
          {pageTitle && <p className="mt-2 text-base font-bold text-ink">{leagueName}</p>}
          {pageDescription && (
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-ink-muted">{pageDescription}</p>
          )}
        </div>
        {actions && (
          <div className="flex w-full flex-wrap items-stretch gap-2 sm:w-auto sm:flex-nowrap sm:items-center">
            {actions}
          </div>
        )}
      </div>

      {team}

      <p className={`mt-6 text-base font-bold text-ink ${mockEntry ? "md:max-2xl:mt-3" : ""}`}>{derivedLabel}</p>

      {/* With the mock draft entry, the header must be no taller than without it.
          On a wide page the entry is a third column. From md to there it shares
          the last row with "Last updated": the first two tracks together are
          the Roster column, and the entry's button is the first one alone. */}
      <div
        className={`mt-6 grid gap-6 ${
          mockEntry
            ? "md:max-2xl:mt-4 md:max-2xl:grid-cols-[216px_calc(50%-252px)_minmax(0,1fr)] md:max-2xl:gap-y-0 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_240px]"
            : "md:grid-cols-2"
        }`}
      >
        <Section title="Roster" className={mockEntry ? "md:max-2xl:col-span-2" : ""}>
          {rosterTags.length > 0 ? (
            <TagList tags={rosterTags} />
          ) : (
            <p className="text-sm text-ink-subtle">Roster shape unavailable.</p>
          )}
        </Section>
        <Section title="Scoring">
          {scoringTags.length > 0 ? (
            <ScoringTagList tags={scoringTags} />
          ) : (
            <p className="text-sm text-ink-subtle">Standard scoring.</p>
          )}
        </Section>
        {mockEntry}
        {mockEntry &&
          footer(
            "min-w-0 border-t border-line-soft pt-4 md:max-2xl:col-span-2 md:max-2xl:border-t-0 md:max-2xl:pt-0 md:max-2xl:[&>p:first-child]:gap-y-0 md:max-2xl:[&>p:first-child]:leading-5 2xl:col-span-3",
          )}
      </div>

      {!mockEntry && footer("mt-6 border-t border-line-soft pt-4")}
    </section>
  );
}

function Section({ title, className = "", children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="ss-label font-semibold text-ink-subtle">{title}</p>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function TagList({ tags }: { tags: FormatTag[] }) {
  // Format meta is a plain outlined tag; per-slot counts are a wash-filled tag,
  // so the two read apart by fill as well as by their words.
  return (
    <ul className="flex flex-wrap gap-1.5" role="list">
      {tags.map((t) => (
        <li key={t.key} className={`ss-tag ${t.tone === "position" ? "ss-tag-wash" : ""}`}>
          {t.label}
        </li>
      ))}
    </ul>
  );
}

function MetaFooter({
  className,
  lastUpdatedLabel,
  cached,
  coverage,
  sourceDisplay,
  formatDisplay,
  derivedLabel,
  fallbackDisplay,
  pickSourceDisplay,
  sourceIsFixed,
  namesDraftRoomSource,
}: {
  /** Where it sits, and the rule above it. */
  className: string;
  sourceIsFixed: boolean;
  namesDraftRoomSource: boolean;
  lastUpdatedLabel: string;
  cached: boolean;
  coverage: "exact" | "fallback" | "none";
  sourceDisplay: string;
  formatDisplay: string;
  derivedLabel: string;
  fallbackDisplay: string | null;
  pickSourceDisplay: string | null;
}) {
  return (
    <div className={className}>
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-ink-subtle">
        <span>
          Last updated {lastUpdatedLabel}
          {cached ? " (served from cache)" : " (fresh from Sleeper)"}
          {coverage !== "none" ? "," : ""}
        </span>
        {coverage !== "none" && (
          <span>
            values via <span className="text-ink-muted">{sourceDisplay}</span>,{" "}
            {/* The header's value menu names this one while on a league page. */}
            <span data-league-format={formatDisplay} className="text-ink-muted">
              {formatDisplay}
            </span>
            {pickSourceDisplay ? "," : ""}
          </span>
        )}
        {coverage !== "none" && pickSourceDisplay && (
          <span>picks via {pickSourceDisplay}</span>
        )}
      </p>

      {namesDraftRoomSource && (
        <p className="mt-1 text-sm text-ink-subtle">
          {`The draft room uses ${coverage === "none" ? "FF Beacon" : sourceDisplay} values.`}
        </p>
      )}

      {coverage === "fallback" && fallbackDisplay && (
        <p
          role="status"
          className="mt-3 border-l-2 border-line pl-3 text-sm leading-relaxed text-ink-muted"
        >
          This league uses scoring that {sourceDisplay} does not publish values for.
          Player values on this page use the closest match, {formatDisplay}. The
          scoring shown above is the league&apos;s own.
          {sourceIsFixed
            ? ""
            : " A different value source in the site header may match more closely."}
        </p>
      )}

      {coverage === "none" && (
        <p
          role="status"
          className="mt-3 border-l-2 border-line pl-3 text-sm font-bold leading-relaxed text-ink"
        >
          No data source covers {derivedLabel} yet. Players still show with names;
          values are unavailable for this combination.
        </p>
      )}
    </div>
  );
}
