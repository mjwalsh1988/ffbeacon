import { readerAccess } from "@/lib/account-tracking/reader-access";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { pageShareMetadata } from "@/lib/page-og";
import { serializeJsonLd, webApplicationJsonLd } from "@/lib/json-ld";
import { resolveFormatSlug, resolveSourceSlug } from "@/lib/preferences";
import { getActiveFormats, getAvailableSources } from "@/lib/source";
import { isBoardScope } from "@/lib/ranking-boards";
import { loadRankingBuilderSettings } from "@/lib/ranking-boards/settings";
import {
  latestAccountRunBoardId,
  loadAccountRun,
  loadBoardChange,
  loadGuestRun,
  type LoadedRun,
} from "@/lib/ranking-boards/run-store";
import { buildRunPayload, type RunPayload } from "@/lib/ranking-boards/run-payload";
import { readGuestId } from "@/lib/ranking-boards/guest";
import { loadRankerSiteStats } from "@/lib/ranking-boards/community-state";
import { PageBody } from "@/components/app-shell/page-body";
import { MockDraftBar } from "@/components/mock-draft/mock-draft-bar";
import { SectionLoadingCard } from "@/components/section-loading-card";
import { BoardUsagePanel } from "@/components/membership/board-usage-panel";
import { loadBoardCost } from "@/lib/membership/ad-state";
import { loadBoardOffer, loadBoardUsage } from "@/lib/membership/board-limit";
import { boardsToDelete, canAddBoard, LIMIT_UNREAD_PAGE } from "@/lib/membership/board-usage";
import { loadMonthlyPrice } from "@/lib/membership/game-plan-gate";
import { RankerApp } from "./ranker-app";
import { WrittenSections } from "./written-sections";
import type { WizardBoard } from "./types";

const PATH = "/tools/custom-rankings";
// Keywords first and the brand second, the Trade Calculator split (plan 4).
// Absolute, because the site template would add a second "| FF Beacon".
const META_TITLE = "Custom Fantasy Football Rankings Builder | Beacon Ranker by FF Beacon";
const SHARE_TITLE = "Custom Fantasy Football Rankings Builder";
const META_DESCRIPTION =
  "Make your own fantasy football rankings by ranking players head to head, two at a time. Free custom rankings for any format, with tiers and IDP.";

export const metadata: Metadata = {
  title: { absolute: META_TITLE },
  description: META_DESCRIPTION,
  alternates: { canonical: PATH },
  ...pageShareMetadata({
    key: "custom-rankings",
    title: SHARE_TITLE,
    description: META_DESCRIPTION,
    path: PATH,
  }),
};

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CustomRankingsPage({
  searchParams,
}: {
  searchParams: Promise<{ board?: string; claim?: string }>;
}) {
  const params = await searchParams;
  // Only masthead counts and links to community boards, so the builder goes on
  // without them.
  const stats = await loadRankerSiteStats().catch((err: unknown) => {
    console.error("[custom rankings] site stats read failed", err);
    return null;
  });
  const publishedFormatSlugs = stats?.publishedFormatSlugs ?? [];

  const chips = ["Free", "Tiers and IDP"];
  const statRows = stats
    ? [
        { label: "Boards built", value: stats.boardsBuilt.toLocaleString("en-US") },
        { label: "Players ranked", value: stats.playersRanked.toLocaleString("en-US") },
        ...(stats.communityBoards > 0
          ? [{ label: "In community rankings", value: stats.communityBoards.toLocaleString("en-US") }]
          : []),
      ]
    : [];

  return (
    <main id="main">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(
            webApplicationJsonLd({
              name: "Beacon Ranker: Custom Fantasy Football Rankings Builder",
              description: META_DESCRIPTION,
              url: PATH,
              category: "SportsApplication",
            }),
          ),
        }}
      />
      <PageBody>
        {/* The page opens on the builder: a compact title, then the control.
            The intro copy and the site figures follow it. */}
        <header>
          <p className="ss-kicker">Tools</p>
          <h1 className="ss-display mt-2 text-[clamp(32px,5vw,52px)]">
            Build your own fantasy football rankings
          </h1>
        </header>
        <div className="mt-8">
          <Suspense fallback={<SectionLoadingCard section="Rankings builder" message="Loading your boards and the rankings to start from" />}>
            <Builder
              boardParam={params.board}
              claim={params.claim === "1"}
              publishedFormatSlugs={publishedFormatSlugs}
            />
          </Suspense>
        </div>
        <div className="ss-section mt-12 max-w-3xl md:mt-16">
          <p className="text-[17px] leading-relaxed text-ink-muted">
            Beacon Ranker asks you about two players at a time and builds your custom rankings from the answers. Start from FF Beacon&apos;s rankings or another source, draw tiers, and save the board.
          </p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {chips.map((chip) => (
              <li key={chip} className="ss-tag">
                {chip}
              </li>
            ))}
          </ul>
          {!stats && (
            <p className="mt-6 text-base text-ink-muted">
              Board and player counts could not be loaded just now.
            </p>
          )}
          {stats && (
            <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-4">
              {statRows.map((s) => (
                <div key={s.label} className="flex flex-col">
                  <dt className="ss-label order-2 mt-1 text-ink-muted">{s.label}</dt>
                  <dd className="ss-display text-[32px]">{s.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        <MockDraftBar placement="custom-rankings" className="mt-12" />
        <Written />
      </PageBody>
    </main>
  );
}

async function Written() {
  const [settings, boardCost] = await Promise.all([
    loadRankingBuilderSettings(createAdminClient()),
    loadBoardCost(),
  ]);
  return (
    <div className="mt-12 md:mt-16">
      <WrittenSections
        winsBeforePrompt={settings.builder.winsBeforePrompt}
        guestCapMulti={settings.guests.capMulti}
        guestCapSingle={settings.guests.capSingle}
        retentionHours={settings.guests.retentionHours}
        defaultDepthMulti={settings.builder.defaultDepthMulti}
        defaultDepthSingle={settings.builder.defaultDepthSingle}
        boardCost={boardCost}
      />
    </div>
  );
}

async function Builder({
  boardParam,
  claim,
  publishedFormatSlugs,
}: {
  boardParam: string | undefined;
  claim: boolean;
  publishedFormatSlugs: string[];
}) {
  const supabase = await createClient();
  const admin = createAdminClient();
  const {
    data: { user: sessionUser },
  } = await supabase.auth.getUser();
  // A suspended account is read as signed out: no account data.
  const user = (await readerAccess()).state === "suspended" ? null : sessionUser;
  const presetBoardId = boardParam && UUID_RE.test(boardParam) ? boardParam : null;

  // The resolved source and format are only READ here, as the wizard's
  // starting point. Nothing on this page writes them back (plan 5.1).
  const [settings, formats, registry, sourcePref, formatPref, guestId] = await Promise.all([
    loadRankingBuilderSettings(admin),
    getActiveFormats(supabase),
    getAvailableSources(supabase),
    resolveSourceSlug(supabase, undefined),
    resolveFormatSlug(supabase, undefined),
    readGuestId(),
  ]);

  let run: LoadedRun | null = null;
  // A signed-in reader who still holds a guest board is offered it: after a
  // sign-in from the header (never claimed without asking, the browser may be
  // shared), or to try a claim link's failed claim again. A failed read offers
  // nothing and keeps the cookie.
  let guestBoardName: string | null = null;
  if (user && guestId) {
    const { data } = await admin
      .from("ranking_guest_boards")
      .select("name")
      .eq("guest_id", guestId)
      .maybeSingle();
    guestBoardName = data?.name ?? null;
  }
  const usage = user ? await loadBoardUsage(supabase, user.id) : null;
  const atLimit = usage !== null && usage.plan !== "everyone" && !canAddBoard(usage);
  const offer = atLimit ? await loadBoardOffer(usage) : null;
  const panel = atLimit ? (
    <BoardUsagePanel
      usage={usage}
      offer={offer}
      monthlyPrice={offer === "buy" ? await loadMonthlyPrice() : null}
      className="mb-8"
    />
  ) : null;
  // Every run writes to a board, so none can start until boards are deleted.
  if (usage && boardsToDelete(usage) > 0) {
    return (
      <>
        {panel}
        {guestBoardName && (
          <p className="mb-6 max-w-[65ch] text-base leading-relaxed text-ink">
            This browser also has a guest board named {guestBoardName}. To keep it, make room for one more board, then
            come back here. It is deleted {settings.guests.retentionHours} hours after your last change to it.
          </p>
        )}
        <Link href="/my-beacon/rankings" className="ss-btn ss-btn-outline min-h-11">
          Open My Rankings
        </Link>
      </>
    );
  }

  let boards: WizardBoard[] = [];
  // A failed read is not "no run". The builder is not offered over it: a guest
  // starting again would write over the board that is still there.
  let runFailed = false;
  const noteRunFailure = () => {
    runFailed = true;
    return null;
  };
  if (user) {
    // With a board named in the URL its run loads in the same wave.
    const [boardRows, latest, presetRun] = await Promise.all([
      supabase
        .from("user_ranking_boards")
        .select("id, name, scope, includes_defenders, format_config_id, user_ranking_board_players(count)")
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false }),
      presetBoardId || claim
        ? Promise.resolve(presetBoardId)
        : latestAccountRunBoardId(supabase, user.id).catch(noteRunFailure),
      presetBoardId && !claim
        ? loadAccountRun(supabase, presetBoardId).catch(noteRunFailure)
        : Promise.resolve(null),
    ]);
    boards = (boardRows.data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      scope: isBoardScope(row.scope) ? row.scope : "overall",
      includesDefenders: row.includes_defenders,
      formatSlug: formats.find((f) => f.id === row.format_config_id)?.slug ?? null,
      playerCount:
        (row.user_ranking_board_players as unknown as { count: number }[] | null)?.[0]?.count ?? 0,
    }));
    if (presetRun) run = presetRun;
    else if (latest && !claim && !presetBoardId) {
      run = await loadAccountRun(supabase, latest).catch(noteRunFailure);
    }
  } else if (guestId) {
    run = await loadGuestRun(admin, guestId).catch(noteRunFailure);
  }

  if (runFailed) {
    return (
      <>
        {panel}
        <p className="mb-6 max-w-[65ch] text-base leading-relaxed text-ink">
          We could not load your run just now. Nothing was changed. Try again in a moment.
        </p>
        <a
          href={presetBoardId ? `${PATH}?board=${presetBoardId}` : PATH}
          className="ss-btn ss-btn-outline min-h-11"
        >
          Try again
        </a>
      </>
    );
  }

  let payload: RunPayload | null = null;
  if (run) {
    payload = await buildRunPayload(run, settings, {
      communityPublished: publishedFormatSlugs.includes(run.setup.meta.formatSlug),
      // A failed read shows the run; every write to the board checks again.
      boardChange:
        run.kind === "board" ? await loadBoardChange(supabase, run).catch(() => null) : null,
    });
  }

  const rankingSources = registry
    .filter((s) => s.data_type.includes("rankings"))
    .map((s) => ({
      slug: s.slug,
      displayName: s.display_name,
      supportedFormatSlugs: s.supported_format_slugs,
    }));

  return (
    <>
      {panel}
      {user && !usage && <p className="mb-6 text-base text-ink">{LIMIT_UNREAD_PAGE}</p>}
      <RankerApp
        initialPayload={payload}
        signedIn={Boolean(user)}
        formats={formats.map((f) => ({
          slug: f.slug,
          display_name: f.display_name,
          league_type: f.league_type,
          scoring_type: f.scoring_type,
          is_superflex: f.is_superflex,
          display_order: f.display_order,
        }))}
        sources={rankingSources}
        defaultSourceSlug={sourcePref.slug}
        defaultFormatSlug={formatPref.slug}
        limits={{
          defaultDepthMulti: settings.builder.defaultDepthMulti,
          defaultDepthSingle: settings.builder.defaultDepthSingle,
          maxDepth: settings.builder.maxDepth,
          capMulti: settings.guests.capMulti,
          capSingle: settings.guests.capSingle,
          retentionHours: settings.guests.retentionHours,
        }}
        boards={boards}
        presetBoardId={presetBoardId}
        hasGuestBoard={!user && Boolean(run)}
        claim={claim && Boolean(user) && Boolean(guestId)}
        guestBoardName={guestBoardName}
        publishedFormatSlugs={publishedFormatSlugs}
      />
    </>
  );
}
