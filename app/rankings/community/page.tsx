import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getActiveFormats } from "@/lib/source";
import { resolveFormatSlug } from "@/lib/preferences";
import { formatPhrase, type RankingFormat } from "@/lib/rankings-formats";
import { pageShareMetadata } from "@/lib/page-og";
import { itemListJsonLd, serializeJsonLd } from "@/lib/json-ld";
import { formatEastern } from "@/lib/datetime";
import { IDP_POSITIONS, POSITIONS, SITE, positionHeading, positionNoun } from "@/lib/site";
import { loadRankerSiteStats } from "@/lib/ranking-boards/community-state";
import { loadRankingBuilderSettings } from "@/lib/ranking-boards/settings";
import {
  loadCommunityFormatRow,
  loadCommunityRankings,
  type CommunityRankingRow,
} from "@/lib/ranking-boards/community-page-data";
import {
  communityGroupHeading,
  communityMovement,
  communityPageState,
  sortCommunityGroups,
  strengthPercent,
  type CommunityPageState,
} from "@/lib/ranking-boards/community-view";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { ProgressBar } from "@/components/manager-pulse/progress-bar";
import { PositionChip } from "@/components/position-chip";
import { PlayerHeadshot } from "@/components/player-headshot";

/**
 * /rankings/community (Beacon Ranker plan, sections 9 and 13.8).
 *
 * Every counted Beacon Ranker board in a format merged head to head into one
 * ranking by the nightly build (lib/community-rankings/). This page only reads
 * the result. No board, name or account is ever shown, because the tables hold
 * none.
 *
 * One page for every format, chosen by `?format=`. The rankings middleware
 * redirect that turns `?format=` into /rankings/<slug> skips this path
 * (lib/rankings-format-redirect.ts). With no `?format=`, the page opens on the
 * first PUBLISHED format, so its canonical is stable for crawlers; with no
 * format published, on the reader's own format.
 *
 * A format below the threshold renders honestly ("boards from 12 of the 25
 * people needed so far"), lists no players, and is noindex. The threshold
 * counts people, not boards: one reader with five boards is one opinion.
 */

export const dynamic = "force-dynamic";

type SearchParams = {
  format?: string | string[];
  pos?: string | string[];
};

type PageProps = { searchParams: Promise<SearchParams> };

type CommunityFormat = RankingFormat & { id: string };

const POSITION_ORDER: readonly string[] = [...POSITIONS, ...IDP_POSITIONS];

const LINK = "ss-link font-bold text-ink";

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

type Resolved = {
  formats: CommunityFormat[];
  format: CommunityFormat | null;
  /** The format the bare URL opens on: the first published one, if any. */
  defaultSlug: string | null;
  publishedSlugs: string[];
  state: CommunityPageState;
  builtAt: string | null;
};

/** Shared by generateMetadata and the page, so both agree on the format. */
const resolvePage = cache(async (rawFormat: string | undefined): Promise<Resolved> => {
  const supabase = await createClient();
  const [activeFormats, stats, settings] = await Promise.all([
    getActiveFormats(supabase),
    loadRankerSiteStats().catch(() => null),
    loadRankingBuilderSettings(createAdminClient()),
  ]);
  const formats = activeFormats as unknown as CommunityFormat[];
  const publishedSlugs = formats
    .map((f) => f.slug)
    .filter((slug) => stats?.publishedFormatSlugs.includes(slug));
  const defaultPublished = publishedSlugs[0] ?? null;

  const requested = rawFormat?.trim().toLowerCase();
  let format = requested ? (formats.find((f) => f.slug === requested) ?? null) : null;
  if (!format && defaultPublished) {
    format = formats.find((f) => f.slug === defaultPublished) ?? null;
  }
  if (!format) {
    // resolveFormatSlug only reads (URL, account, cookie, default); it never saves.
    const reader = await resolveFormatSlug(supabase, undefined);
    format = formats.find((f) => f.slug === reader.slug) ?? formats[0] ?? null;
  }

  const row = format ? await loadCommunityFormatRow(format.id) : null;
  return {
    formats,
    format,
    defaultSlug: defaultPublished,
    publishedSlugs,
    state: communityPageState(row, settings.community.minBoardsToPublish),
    builtAt: row?.built_at ?? null,
  };
});

const TITLE = "Community Fantasy Football Rankings";
const DESCRIPTION =
  "Fantasy football rankings built from every saved Beacon Ranker board in a format, merged head to head into one list. No single board is ever shown.";

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const params = await searchParams;
  const resolved = await resolvePage(first(params.format));
  const published = resolved.state.kind === "published" && resolved.format;
  const isDefault = !resolved.format || resolved.format.slug === resolved.defaultSlug;
  const path =
    published && !isDefault
      ? `/rankings/community?format=${resolved.format!.slug}`
      : "/rankings/community";
  const title = published
    ? `${formatPhrase(resolved.format!)} ${TITLE}`
    : TITLE;
  return {
    title,
    description: DESCRIPTION,
    // A noindex page gets no canonical: pointing it at another URL would ask
    // a crawler to treat a page we asked it not to index as a copy of one.
    ...(published ? { alternates: { canonical: path } } : {}),
    robots: published ? { index: true, follow: true } : { index: false, follow: true },
    ...pageShareMetadata({
      key: "community-rankings",
      title,
      description: DESCRIPTION,
      path,
    }),
  };
}

export default async function CommunityRankingsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const resolved = await resolvePage(first(params.format));
  const { format, state } = resolved;

  const rows =
    state.kind === "published" && format ? await loadCommunityRankings(format.id) : [];
  const positionsPresent = POSITION_ORDER.filter((p) => rows.some((r) => r.position === p));
  const rawPos = first(params.pos)?.toUpperCase();
  const pos = rawPos && positionsPresent.includes(rawPos) ? rawPos : null;
  const shown = pos
    ? rows.filter((r) => r.position === pos).sort((a, b) => a.positionRank - b.positionRank)
    : rows;

  const groups =
    state.kind === "published"
      ? sortCommunityGroups(state.groups).filter((g) => shown.some((r) => r.groupKey === g))
      : [];
  // Rows whose group the format row did not name still belong on the page.
  for (const r of shown) if (!groups.includes(r.groupKey)) groups.push(r.groupKey);

  const phrase = format ? formatPhrase(format) : "this format";
  const jsonLd =
    shown.length > 0
      ? itemListJsonLd(
          shown.map((r, i) => ({
            position: i + 1,
            url: `${SITE.url}/players/${r.slug}`,
            name: r.name,
          })),
        )
      : null;

  return (
    <main id="main">
      {jsonLd ? (
        <script
          type="application/ld+json"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
        />
      ) : null}
      <PageBody>
        <PageMasthead
          eyebrow="Rankings"
          title="Community fantasy football rankings"
          stats={[
            { label: "Boards counted", value: String(state.boards), accent: "cyan" },
            {
              label: "Players listed",
              value: state.kind === "published" ? String(state.playersListed) : "0",
            },
            {
              label: "Last rebuilt",
              value: resolved.builtAt ? formatEastern(resolved.builtAt) : "Not built yet",
              accent: "plain",
            },
          ]}
        />

        <FormatPicker
          formats={resolved.formats}
          currentSlug={format?.slug ?? null}
          publishedSlugs={resolved.publishedSlugs}
        />

        {state.kind === "building" ? (
          <BuildingState
            phrase={phrase}
            boards={state.boards}
            people={state.people}
            needed={state.needed}
          />
        ) : (
          <>
            {positionsPresent.length > 1 ? (
              <PositionFilter
                formatSlug={format?.slug ?? ""}
                positions={positionsPresent}
                current={pos}
              />
            ) : null}
            {groups.length > 1 ? (
              <p className="mt-6 max-w-[70ch] text-base leading-relaxed text-ink-muted">
                Nobody has ranked these groups against each other yet, so they are
                shown separately rather than in one invented order.
              </p>
            ) : null}
            {shown.length === 0 ? (
              <p className="mt-8 text-base text-ink-muted">
                The community board for {phrase} could not be read just now. Try
                again in a minute.
              </p>
            ) : (
              groups.map((group) => (
                <GroupTable
                  key={group}
                  group={group}
                  single={groups.length === 1}
                  phrase={phrase}
                  pos={pos}
                  rows={shown.filter((r) => r.groupKey === group)}
                />
              ))
            )}
          </>
        )}

        {/* The page intro and the build-your-own link sit under the tables. */}
        <div className="ss-rule-section mt-10 max-w-[70ch] pt-4">
          <p className="text-[17px] leading-normal text-ink">
            {`Every saved Beacon Ranker board in ${phrase} merged head to head into one ranking, rebuilt nightly. No single board is ever shown, and nobody who built one is named.`}
          </p>
          <div className="mt-4">
            <Link href="/tools/custom-rankings" className="ss-btn ss-btn-outline">
              Build your own rankings
            </Link>
          </div>
        </div>
      </PageBody>
    </main>
  );
}

function FormatPicker({
  formats,
  currentSlug,
  publishedSlugs,
}: {
  formats: CommunityFormat[];
  currentSlug: string | null;
  publishedSlugs: string[];
}) {
  if (formats.length === 0) return null;
  return (
    <nav aria-labelledby="community-format-heading" className="mt-8">
      <h2
        id="community-format-heading"
        className="ss-label mb-2 font-semibold text-ink-muted"
      >
        Format
      </h2>
      <ul role="list" className="flex flex-wrap">
        {formats.map((f, i) => {
          const current = f.slug === currentSlug;
          const published = publishedSlugs.includes(f.slug);
          return (
            <li key={f.slug} className={i === 0 ? "" : "-ml-0.5"}>
              <Link
                href={`/rankings/community?format=${f.slug}`}
                aria-current={current ? "page" : undefined}
                className="ss-seg"
              >
                {formatPhrase(f)}
                {published ? null : (
                  <span className="ml-1.5 text-sm font-normal">(not enough boards yet)</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function PositionFilter({
  formatSlug,
  positions,
  current,
}: {
  formatSlug: string;
  positions: string[];
  current: string | null;
}) {
  return (
    <nav aria-labelledby="community-position-heading" className="mt-6">
      <h2
        id="community-position-heading"
        className="ss-label mb-2 font-semibold text-ink-muted"
      >
        Position
      </h2>
      <ul role="list" className="ss-scroll flex overflow-x-auto pl-0.5">
        <li className="shrink-0">
          <Link
            href={`/rankings/community?format=${formatSlug}`}
            aria-current={current === null ? "page" : undefined}
            className="ss-seg"
          >
            All
          </Link>
        </li>
        {positions.map((p) => (
          <li key={p} className="-ml-0.5 shrink-0">
            <Link
              href={`/rankings/community?format=${formatSlug}&pos=${p}`}
              aria-current={current === p ? "page" : undefined}
              className="ss-seg"
            >
              {p}
              {positionNoun(p).toUpperCase() !== p ? (
                <span className="sr-only"> ({positionNoun(p, "plural")})</span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function BuildingState({
  phrase,
  boards,
  people,
  needed,
}: {
  phrase: string;
  boards: number;
  people: number;
  needed: number;
}) {
  return (
    <section
      aria-labelledby="community-building-heading"
      className="ss-rule-section mt-10 max-w-2xl pt-4"
    >
      <h2 id="community-building-heading" className="ss-display text-[clamp(32px,4vw,44px)]">
        Not enough people ranking {phrase} yet
      </h2>
      <p id="community-building-count" className="mt-3 text-base leading-relaxed text-ink-muted">
        Boards from {people} of the {needed} people needed so far ({boards}{" "}
        {boards === 1 ? "board" : "boards"} counted). The community board for this
        format appears once {needed} different people each have a board that
        counts, and until then no players are listed here.
      </p>
      <ProgressBar
        className="mt-4"
        done={people}
        failed={0}
        total={needed}
        ariaLabelledBy="community-building-count"
        valueText={`${people} of ${needed} people`}
      />
      <p className="mt-4 text-base">
        <Link href="/tools/custom-rankings" className={LINK}>
          Build yours to help
        </Link>
      </p>
    </section>
  );
}

function GroupTable({
  group,
  single,
  phrase,
  pos,
  rows,
}: {
  group: string;
  single: boolean;
  phrase: string;
  pos: string | null;
  rows: CommunityRankingRow[];
}) {
  const headingId = `community-group-${group}`;
  const heading = pos
    ? `${positionHeading(pos)} in ${phrase}`
    : single
      ? `${phrase} community rankings`
      : communityGroupHeading(group);
  const strengths = rows.map((r) => r.strength);
  const min = Math.min(...strengths);
  const max = Math.max(...strengths);
  const rankLabel = pos ? `${positionHeading(pos, "singular")} rank` : "Rank";

  return (
    <section aria-labelledby={headingId} className="mt-8">
      <h2 id={headingId} className="ss-display text-[clamp(32px,4vw,44px)]">
        {heading}
      </h2>
      <div className="ss-scroll mt-4 overflow-x-auto">
        <table className="ss-table">
          <caption className="sr-only">
            {heading}. Rank, movement since the last rebuild, player, team, how many
            boards ranked him, and strength, the fitted score behind the order.
          </caption>
          <thead>
            <tr>
              <th scope="col" className="w-14 text-center">
                {rankLabel}
              </th>
              <th scope="col">Player</th>
              <th scope="col" className="hidden sm:table-cell">
                Team
              </th>
              <th scope="col" className="hidden sm:table-cell">
                Movement
              </th>
              <th scope="col" className="hidden sm:table-cell">
                Boards
              </th>
              <th scope="col" className="text-right sm:w-48">
                Strength
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const rank = pos ? r.positionRank : r.overallRank;
              return (
                <tr key={r.playerId}>
                  <th scope="row" className="ss-display w-14 text-center text-[34px] font-black">
                    {rank}
                    {pos ? (
                      <span className="ss-label block font-normal normal-case text-ink-muted">
                        {r.overallRank} overall
                      </span>
                    ) : null}
                  </th>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <PlayerHeadshot
                        sleeperId={r.sleeperId}
                        position={r.position}
                        name=""
                        size={32}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <Link
                            href={`/players/${r.slug}`}
                            className="inline-flex min-h-11 items-center font-bold text-ink hover:underline sm:min-h-0"
                          >
                            {r.name}
                          </Link>
                          <PositionChip position={r.position} />
                        </div>
                        {/* Below sm the Team, Movement and Boards columns fold into
                            this second line, so no figure is lost on a phone. */}
                        <p className="ss-fig mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-ink-muted sm:hidden">
                          <span>{r.team ?? "Free agent"}</span>
                          <MovementText previous={r.previousRank} current={r.overallRank} />
                          <span>on {r.boardsCount} {r.boardsCount === 1 ? "board" : "boards"}</span>
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="hidden text-ink-muted sm:table-cell">
                    {r.team ?? "Free agent"}
                  </td>
                  <td className="hidden sm:table-cell">
                    <MovementText previous={r.previousRank} current={r.overallRank} />
                  </td>
                  <td className="hidden text-ink-muted sm:table-cell">
                    on {r.boardsCount} {r.boardsCount === 1 ? "board" : "boards"}
                  </td>
                  <td>
                    <div className="flex items-center justify-end gap-3">
                      <span
                        aria-hidden="true"
                        className="ss-bar ss-bar-sm hidden w-24 sm:block"
                      >
                        <span
                          className="ss-bar-fill block"
                          style={{ width: `${strengthPercent(r.strength, min, max)}%` }}
                        />
                      </span>
                      <span className="ss-fig font-semibold text-ink">
                        {r.strength.toFixed(1)}
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Movement in words AND a triangle: "up 3", "down 2", "new", "same". */
function MovementText({ previous, current }: { previous: number | null; current: number }) {
  const m = communityMovement(previous, current);
  if (m.kind === "up" || m.kind === "down") {
    return (
      <span className={m.kind === "up" ? "ss-up" : "ss-down"}>
        {m.words}
        <span className="sr-only"> since the last rebuild</span>
      </span>
    );
  }
  return (
    <span className={m.kind === "new" ? "font-bold text-ink" : "text-ink-muted"}>
      {m.words}
      <span className="sr-only">
        {m.kind === "new" ? ", not listed at the last rebuild" : " as the last rebuild"}
      </span>
    </span>
  );
}
