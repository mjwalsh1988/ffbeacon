import type { Metadata } from "next";
import { Suspense, cache } from "react";
import { notFound } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { resolveSleeperViewer } from "@/lib/sleeper-handle/resolve";
import { viewerLinkUsername } from "@/lib/sleeper-handle/types";
import { resolveSourceSlug } from "@/lib/preferences";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { describeSource, getAvailableSources } from "@/lib/source";
import { DecisionValuesNotice } from "@/components/decision-values-notice";
import { loadLeagueHeaderActions } from "@/lib/league-header-data";
import { leagueMastheadProps } from "@/lib/league-masthead";
import { loadViewerCandidates } from "@/lib/league-positional-war-data";
import { matchViewerRoster } from "@/lib/league-viewer";
import { loadRosters } from "@/lib/power-pulse/load";
import { formatEastern } from "@/lib/datetime";
import { loadBlueprint, type LoadBlueprintArgs } from "@/lib/league-blueprint/data";
import { readCachedBlueprint } from "@/lib/league-blueprint/cache";
import { loadLeagueBlueprintSettings } from "@/lib/league-blueprint/settings";
import { describeBlueprint } from "@/lib/league-blueprint/share";
import { leagueKindOf } from "@/lib/league-blueprint/league-kind";
import type { BlueprintView } from "@/lib/league-blueprint/types";
import { describeChoices, isEmptyChoices } from "@/lib/league-blueprint/choices";
import { isDynastyLeague, loadMemberChoices, type MemberChoices } from "@/lib/league-blueprint/choices-store";
import { loadPersonalPlan, type PersonalPlan } from "@/lib/league-blueprint/personal";
import { ChoicesNotice, type ChoicesNoticeState } from "@/components/game-plan-choices/choices-notice";
import { ChoicesResult, type ChoicesOutcome } from "@/components/game-plan-choices/choices-result";
import { ChoicesSection } from "@/components/game-plan-choices/choices-section";
import type { LineupTeamOption } from "@/lib/league-lineups/types";
import type { SleeperLeague } from "@/lib/sleeper";
import { LeagueShell } from "@/components/league-shell";
import { LeagueLoadError } from "@/components/league-load-error";
import { getSyncedLeague } from "@/lib/league-synced-page";
import { Panel } from "@/components/dashboard-panel";
import { ShareStrip } from "@/components/share-strip";
import { withUsername } from "@/components/league-schedule/format";
import { leagueHref as buildLeagueHref, leagueHrefWithParams, leaguePath } from "@/lib/league-links";
import { BlueprintControls } from "@/components/league-blueprint/blueprint-controls";
import { SheetSkeleton } from "@/components/league-blueprint/body-skeleton";
import type { TeamAvatars } from "@/components/league-blueprint/bits";
import { Sheet } from "@/components/league-blueprint/sheet";
import { BLUEPRINT_TITLE_ID, Letterhead } from "@/components/league-blueprint/letterhead";
import { StandingPanel } from "@/components/league-blueprint/standing-panel";
import { GradeRings } from "@/components/league-blueprint/grade-rings";
import { LineupTable } from "@/components/league-blueprint/lineup-table";
import { DepthLists } from "@/components/league-blueprint/depth-lists";
import { SharesPanel } from "@/components/league-blueprint/shares-panel";
import { AgeChart } from "@/components/league-blueprint/age-chart";
import { MoversPanel } from "@/components/league-blueprint/movers-panel";
import { SpotlightCard } from "@/components/league-blueprint/spotlight-card";
import { CallsPanel } from "@/components/league-blueprint/calls-panel";
import { loadMarketSignalSettings } from "@/lib/market-signals/settings";
import { CapitalPanel } from "@/components/league-blueprint/capital-panel";
import { gradesDraftCapital } from "@/lib/league-blueprint/grades";
import { PrioritiesPanel } from "@/components/league-blueprint/priorities-panel";
import { StrategyPanel } from "@/components/league-blueprint/strategy-panel";
import { ReviewOfferSection } from "@/components/commerce/review-offer-section";
import { ReviewRail } from "@/components/commerce/review-rail";
import { ReviewStrip } from "@/components/commerce/review-strip";
import { reviewSectionHref } from "@/components/commerce/review-href";
import { loadOfferState, type OfferState } from "@/lib/commerce/offer";
import { refuseLeagueView } from "@/components/league-view-refused";
import { lockedLeaguePage } from "@/lib/league-locked-pages";
import { lockedLeagueMetadata, storedLeagueForMetadata } from "@/lib/league-reader";
import { ChoppedState } from "@/components/league-season/chopped-state";
import { isChoppedLeague } from "@/lib/chopped/league";
import { blueprintBlock } from "@/lib/commerce/team-eligibility";
import { getMembershipAccess } from "@/lib/membership/access";
import { loadGamePlanPaywall, loadMonthlyPrice } from "@/lib/membership/game-plan-gate";
import { canOpenGamePlan, loadGamePlanReader, sharePictureFor } from "@/lib/membership/game-plan-reader";
import { ownRosterId, ownsRoster } from "@/lib/membership/own-team";
import { createSharePictureToken, SHARE_PICTURE_DAYS, sharePicturePath } from "@/lib/membership/share-picture-token";
import { buildLockedGrade, loadStoredGrade } from "@/lib/membership/locked-grade";
import { loadLockedNotice } from "@/lib/membership/locked-notice";
import { loadAdWindow, loadBoardBenefit, loadMockBoards, loadCheapestReview } from "@/lib/membership/ad-state";
import { OverviewReviewRow } from "@/components/membership/overview-review-row";
import { listPerkCodes } from "@/lib/membership/perk-codes";
import { LockedGamePlan, type LockedGrade, type MemberLock } from "@/components/membership/locked-game-plan";
import { GamePlanAheadNotice, loadGamePlanNoticeDate } from "@/components/membership/game-plan-ahead-notice";
import { PREMIUM_PREVIEW_CLOSING, premiumGamePlanLockedPage } from "@/components/membership/game-plan-locked-page";

export const dynamic = "force-dynamic";

/**
 * Team Blueprint: one roster read as a one-page report card. Plan of record:
 * docs/completed/team-blueprint/team-blueprint-plan.md section 9; the sheet
 * layout is components/league-blueprint/sheet.tsx.
 *
 * The whole sheet, letterhead included, awaits loadBlueprint inside one
 * Suspense boundary, so the grade in the letterhead and the figures under it
 * are always from the same stored view; the skeleton prints the team name and
 * league, which are known before the body runs.
 */

/** Digits only, 1 to 3 characters (plan 15). Anything else is no roster. */
function rosterParam(value: string | undefined): number | null {
  if (typeof value !== "string" || !/^\d{1,3}$/.test(value)) return null;
  const n = Number(value);
  return n > 0 ? n : null;
}

type TeamRow = LineupTeamOption & { eliminatedWeek: number | null; playerCount: number; avatarId: string | null };

const loadTeams = cache(async (leagueRowId: string): Promise<TeamRow[]> => {
  const rosters = await loadRosters(createAdminClient(), leagueRowId);
  return rosters
    .map((r) => ({
      sleeperRosterId: r.sleeperRosterId,
      rosterRowId: r.id,
      teamName: r.teamName,
      ownerHandle: r.ownerHandle,
      record: { wins: r.wins, losses: r.losses, ties: r.ties },
      eliminatedWeek: r.eliminatedWeek ?? null,
      playerCount: r.playerSleeperIds.length,
      avatarId: r.ownerAvatarId,
    }))
    .sort((a, b) => a.sleeperRosterId - b.sleeperRosterId);
});

/** The member's unused included review code, or null. A failed read shows none. */
async function loadIncludedCode(admin: ReturnType<typeof createAdminClient>, userId: string) {
  try {
    const free = (await listPerkCodes(admin, userId)).find((c) => c.state === "available");
    return free ? { reviewName: free.productName, code: free.code } : null;
  } catch (err) {
    console.error("[membership] included code read failed", err instanceof Error ? err.message : err);
    return null;
  }
}

/** The sign-in notice's words: its own once the Game Plan is part of Beacon Plus. */
async function gamePlanNotice(page: ReturnType<typeof lockedLeaguePage>, premium: boolean) {
  return premium ? premiumGamePlanLockedPage(page, await loadMonthlyPrice()) : page;
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ league_id: string }>;
  searchParams: Promise<{ roster?: string }>;
}): Promise<Metadata> {
  const { league_id } = await params;
  // Signed out: the preview card only, from the stored row, with no sync
  // (lib/league-locked-pages.ts).
  const sp = await searchParams;
  // A link to one team keeps that team's card: the image route reads the
  // stored Blueprint only, so this costs nothing here.
  const lockedRoster = rosterParam(sp.roster);
  // Once premium, nothing here may say more than the overall grade does.
  const { premium } = await loadGamePlanPaywall();
  const lockedMetadata = await lockedLeagueMetadata(
    league_id,
    await gamePlanNotice(lockedLeaguePage("game-plan"), premium),
    lockedRoster !== null
      ? `/api/og/blueprint/${league_id}/${lockedRoster}`
      : `/api/og/league/${league_id}`,
    premium ? PREMIUM_PREVIEW_CLOSING : undefined,
  );
  if (lockedMetadata) return lockedMetadata;
  const league = await storedLeagueForMetadata(league_id);
  if (!league) return { title: "Game Plan", robots: { index: false, follow: true } };
  const roster = rosterParam(sp.roster);
  const team = roster !== null ? (await loadTeams(league.id)).find((t) => t.sleeperRosterId === roster) : null;
  const title = team ? `${team.teamName} Game Plan, ${league.name}` : `${league.name} Game Plans`;
  const description = premium
    ? `${team ? `${team.teamName}'s Game Plan` : "A Game Plan"} in ${league.name}. The overall grade is free to see with an account; the full plan is part of Beacon Plus.`
    : team
      ? `${team.teamName}'s plan in ${league.name}: grades by position, buy and sell calls, three trade shapes and the two best trade partners.`
      : `A one-page plan for any team in ${league.name}: grades by position, buy and sell calls, three trade shapes and the two best trade partners.`;
  const ogPath = team ? `/api/og/blueprint/${league_id}/${team.sleeperRosterId}` : null;
  return {
    title,
    description,
    // Never indexed: it is about one league's members.
    robots: { index: false, follow: true },
    openGraph: { title, description, ...(ogPath ? { images: [{ url: ogPath, width: 1200, height: 630 }] } : {}) },
    twitter: { card: "summary_large_image", title, ...(ogPath ? { images: [ogPath] } : {}) },
  };
}

export default async function LeagueBlueprintPage({
  params,
  searchParams,
}: {
  params: Promise<{ league_id: string }>;
  searchParams: Promise<{ roster?: string; username?: string; source?: string; plan?: string }>;
}) {
  const { league_id: sleeperLeagueId } = await params;
  // The league page budget (lib/league-view-gate.ts). First, before any read.
  const refused = await refuseLeagueView(
    sleeperLeagueId,
    lockedLeaguePage("game-plan"),
    searchParams,
    async (page) => gamePlanNotice(page, (await loadGamePlanPaywall()).premium),
  );
  if (refused) return refused;
  const sp = await searchParams;
  if (!/^\d{1,20}$/.test(sleeperLeagueId)) notFound();

  const synced = await getSyncedLeague(sleeperLeagueId);
  // Only a league Sleeper says is not there is a 404. A failed sync answers from
  // the stored row, or shows the retry state when there is none.
  if (synced.status === "failed") return <LeagueLoadError />;
  if (synced.status !== "ok") notFound();
  const { league, cached: pulseCached } = synced;

  const supabase = await createClient();
  const admin = createAdminClient();
  const viewer = await resolveSleeperViewer(supabase, sp.username);
  const linkUsername = viewerLinkUsername(viewer);

  const [{ otherLeagues }, resolvedSource, registry, teams, candidates, offer, reader] = await Promise.all([
    loadLeagueHeaderActions(
      supabase,
      league.id,
      sleeperLeagueId,
      viewer,
      league.season != null ? String(league.season) : null,
    ),
    resolveSourceSlug(supabase, sp.source),
    getAvailableSources(supabase),
    loadTeams(league.id),
    loadViewerCandidates(supabase, league.id),
    loadOfferState(admin),
    loadGamePlanReader(league.id),
  ]);
  if (teams.length === 0) notFound();
  // Owner rule 2026-12-21: a tool that returns a decision always prices on FF
  // Beacon values. The reader's source is used only for the notice.
  const decisionSource = FFBEACON_SOURCE_SLUG;
  const readerSourceName =
    resolvedSource.slug && resolvedSource.slug !== decisionSource
      ? describeSource(registry, resolvedSource.slug)
      : null;

  // Which roster: the ?roster= param (validated, must be in this league), else
  // the viewer's own team, else the first roster with the sheet saying so. This
  // only picks the team shown. `reader` decides who may open it.
  const requested = rosterParam(sp.roster);
  if (sp.roster !== undefined && (requested === null || !teams.some((t) => t.sleeperRosterId === requested))) {
    notFound();
  }
  const viewerRosterId = matchViewerRoster(candidates, viewer?.username ?? null, null, viewer?.sleeperUserId ?? null);
  const provenTeam = reader.kind === "member" || reader.kind === "admin" ? reader.team : null;
  const provenRosterId = provenTeam ? ownRosterId(provenTeam) : null;
  const matchedRosterId = viewerRosterId ?? provenRosterId;
  const rosterId = requested ?? matchedRosterId ?? teams[0].sleeperRosterId;
  const chosenByDefault = requested === null && matchedRosterId === null;
  // A member is told a team is theirs only when the account says so. So is a
  // reader without access: a friend's link names the friend, not the reader.
  const viewerIsReader = viewer !== null && (viewer.source === "saved" || viewer.sleeperUserId !== null);
  const own = provenTeam
    ? ownsRoster(provenTeam, rosterId)
    : rosterId === viewerRosterId && (reader.kind === "free" || viewerIsReader);
  const team = teams.find((t) => t.sleeperRosterId === rosterId)!;

  const context = await resolveLeagueContext(
    admin,
    league.metadata as unknown as SleeperLeague,
    decisionSource,
  );
  const season = String(league.season ?? new Date().getUTCFullYear());
  // A chopped team has no plan to build or sell; an empty one has nothing to sell.
  const block = blueprintBlock(
    isChoppedLeague(
      (league.metadata as unknown as SleeperLeague).settings,
      teams.map((t) => t.eliminatedWeek),
    ),
    team,
  );
  const choppedWeek = block?.kind === "chopped" ? block.week : null;

  const homeHref = linkUsername
    ? `/tools/league-pulse?username=${encodeURIComponent(linkUsername)}`
    : "/tools/league-pulse";
  const leagueHref = buildLeagueHref(sleeperLeagueId, "", linkUsername);
  const canonical = leaguePath(sleeperLeagueId, `/game-plan?roster=${rosterId}`);
  const shell = {
    sleeperLeagueId,
    activeTab: "blueprint" as const,
    viewer,
    homeHref,
    crumbs: [{ label: league.name, href: leagueHref }, { label: own ? "My Game Plan" : "Game Plan" }],
    // Once the Game Plan is part of Beacon Plus nobody else can open this page,
    // so there is no page link to give out.
    copyHref: reader.kind === "free" ? canonical : null,
    copyAriaLabel: `Copy link to ${team.teamName}'s Game Plan`,
    otherLeagues,
    masthead: { ...leagueMastheadProps(league, context, pulseCached), sourceIsFixed: true },
  };

  // Beacon Plus. A reader without access, and a member on a team that is not
  // theirs, get the locked page. The overall grade is the only thing that leaves
  // the report (lib/membership/locked-grade.ts).
  if (!canOpenGamePlan(reader, rosterId)) {
    if (choppedWeek !== null) {
      return (
        <LeagueShell {...shell}>
          <div className="mt-6">
            <ChoppedState week={choppedWeek} teamName={team.teamName} own={own} />
          </div>
        </LeagueShell>
      );
    }
    let grade: LockedGrade;
    if (context.coverage === "none") {
      grade = { kind: "no-coverage" };
    } else if (chosenByDefault) {
      grade = {
        kind: "pick",
        action: leaguePath(sleeperLeagueId, "/game-plan"),
        username: linkUsername,
        teams: teams.map((t) => ({ rosterId: t.sleeperRosterId, name: t.teamName })),
      };
    } else if (team.playerCount === 0) {
      grade = { kind: "empty" };
    } else {
      const args = { admin, league, rosterId, resynced: !pulseCached, season, context };
      // A build can take many seconds, so the page does not wait for one.
      grade = (await loadStoredGrade(args)) ?? { kind: "loading", load: buildLockedGrade(args) };
    }
    const kind = leagueKindOf(league.metadata).kind;
    const lockedProps = {
      teamName: team.teamName,
      leagueName: league.name,
      teamCount: teams.length,
      own,
      grade,
      draftLine: gradesDraftCapital(kind),
    };
    if (reader.kind === "member" || (reader.kind === "not-member" && reader.checkFailed)) {
      // They have paid, or may have, so nothing here is for sale.
      const member: MemberLock =
        reader.kind === "not-member"
          ? { kind: "unchecked" }
          : reader.team.status === "unknown"
            ? { kind: reader.team.reason === "failed" ? "team-unread" : "unknown-team" }
            : {
                kind: "other-team",
                ownHref:
                  provenRosterId !== null ? leaguePath(sleeperLeagueId, `/game-plan?roster=${provenRosterId}`) : null,
              };
      return (
        <LeagueShell {...shell}>
          <LockedGamePlan {...lockedProps} monthlyPrice={null} notice={null} member={member} />
        </LeagueShell>
      );
    }
    const [access, monthlyPrice, boardLimit, mockBoards] = await Promise.all([
      getMembershipAccess(),
      loadMonthlyPrice(),
      loadBoardBenefit(),
      loadMockBoards(),
    ]);
    const notice = access.userId ? await loadLockedNotice(access.userId) : null;
    // The review row closes the locked page once Beacon Plus is on sale. Nothing
    // is for sale while an order of theirs may be waiting unseen.
    const review =
      notice?.kind !== "unread" && block === null && context.coverage !== "none" && (await loadAdWindow())
        ? await loadCheapestReview("blueprint")
        : null;
    return (
      <LeagueShell {...shell}>
        <LockedGamePlan
          {...lockedProps}
          monthlyPrice={monthlyPrice}
          boardLimit={boardLimit}
          mockBoards={mockBoards}
          notice={notice}
        />
        {review && (
          <OverviewReviewRow
            placement="blueprint"
            review={review}
            sleeperLeagueId={sleeperLeagueId}
            rosterId={chosenByDefault ? null : rosterId}
            linkUsername={linkUsername}
          />
        )}
      </LeagueShell>
    );
  }

  // A stored view already in hand lets loadBlueprint skip one read on its
  // warm path. One indexed row; no build.
  const cachedNow =
    context.coverage === "none" || choppedWeek !== null
      ? null
      : await readCachedBlueprint(admin, {
          leagueRowId: league.id,
          rosterId,
          season,
          source: context.sourceSlug,
        });

  // The member's own choices, for a team proven to be theirs; "none" for every
  // other team and reader (lib/league-blueprint/choices-store.ts).
  const member: MemberChoices =
    block === null && context.coverage !== "none" ? await loadMemberChoices(admin, league, rosterId) : { kind: "none" };
  const planHref = (standard: boolean) => {
    const qs = new URLSearchParams({ roster: String(rosterId) });
    if (typeof sp.source === "string" && sp.source !== "") qs.set("source", sp.source);
    if (standard) qs.set("plan", "standard");
    return withUsername(leagueHrefWithParams(sleeperLeagueId, "/game-plan", qs), linkUsername);
  };

  // The review is sold in three places on this page, by width: a strip under the
  // controls below xl, a sticky rail beside the sheet from xl, and section 13 at
  // the foot of the sheet at every width. Outside the stored view on purpose: the
  // cache, the fingerprint and the share images know nothing about it.
  const showOffer =
    block === null &&
    context.coverage !== "none" &&
    offer.settings.placements.blueprintSection &&
    offer.availability.reason !== "closed" &&
    offer.products.some((p) => p.family === "team-review" && p.placements.includes("blueprint"));
  const offerRosterId = chosenByDefault ? null : rosterId;

  // Sharing. Free: the open picture and the page link. Beacon Plus: a signed
  // picture link, made here for the account's own team and for nobody else.
  let share: ShareMode = { kind: "open" };
  if (reader.kind !== "free") {
    const userId = sharePictureFor(reader, rosterId);
    const token = userId ? createSharePictureToken({ sleeperLeagueId, rosterId, userId }) : null;
    share = token ? { kind: "signed", imageHref: sharePicturePath(sleeperLeagueId, rosterId, token) } : { kind: "none" };
  }

  // Beacon Plus: a member has paid, so the page sells once, at its foot. One we
  // could not check may have paid, and is shown the same.
  const access = reader.kind === "member" || (await loadAdWindow()) ? await getMembershipAccess() : null;
  const memberView = access !== null && (access.isMember || access.checkFailed === true);
  const sellBeside = showOffer && !memberView;
  const included = access?.isMember && showOffer && access.userId ? await loadIncludedCode(admin, access.userId) : null;
  // Until the program starts: when it does, and where to buy ahead.
  const aheadDate = block === null && reader.kind === "free" ? await loadGamePlanNoticeDate() : null;

  return (
    <LeagueShell {...shell}>
      {/* The controls share a wrapper with the sheet so the sticky bar has the
          whole page to travel in; a wrapper of its own height pins it nowhere. */}
      <div className="mt-6">
        <BlueprintControls sleeperLeagueId={sleeperLeagueId} linkUsername={linkUsername} rosterId={rosterId} teams={teams} />
        {chosenByDefault && (
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            No team was chosen, so this is the first team in the league. Pick yours above.
          </p>
        )}

        {sellBeside && (
          <ReviewStrip
            offer={offer}
            placement="blueprint"
            sleeperLeagueId={sleeperLeagueId}
            rosterId={offerRosterId}
            linkUsername={linkUsername}
            teamName={chosenByDefault ? null : team.teamName}
            detailHref={reviewSectionHref({ sleeperLeagueId, rosterId, linkUsername })}
            countView={false}
            className="mt-6 xl:hidden"
          />
        )}

        <div className={sellBeside ? "grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]" : ""}>
          <div className="min-w-0">
            {choppedWeek !== null ? (
              <div className="mt-6">
                <ChoppedState week={choppedWeek} teamName={team.teamName} own={own} />
              </div>
            ) : (
            <>
            {aheadDate && <GamePlanAheadNotice startDate={aheadDate} />}
            {member.kind !== "none" && (
              <Suspense
                key={`choices-${rosterId}`}
                fallback={<p className="mt-6 text-sm text-ink-muted">Loading your choices for this team.</p>}
              >
                <ChoicesSection
                  member={member}
                  league={league}
                  rosterId={rosterId}
                  place="game-plan"
                  headingLevel={2}
                  modelRead={cachedNow?.view.standing.status?.label ?? null}
                />
              </Suspense>
            )}
            <Suspense
              key={`${rosterId}-${context.sourceSlug}`}
              fallback={
                <SheetSkeleton
                  teamName={team.teamName}
                  season={season}
                  own={own}
                  showCapital={gradesDraftCapital(leagueKindOf(league.metadata).kind)}
                />
              }
            >
              <BlueprintBody
                leagueId={sleeperLeagueId}
                league={league}
                rosterId={rosterId}
                chosenByDefault={chosenByDefault}
                teamName={team.teamName}
                avatars={Object.fromEntries(teams.map((t) => [t.sleeperRosterId, t.avatarId]))}
                sourceSlug={decisionSource}
                resynced={!pulseCached}
                linkUsername={linkUsername}
                linkSource={typeof sp.source === "string" && sp.source !== "" ? sp.source : null}
                canonical={canonical}
                own={own}
                share={share}
                prefetched={{ context, cached: cachedNow }}
                offer={showOffer ? offer : null}
                included={included}
                member={member}
                standard={sp.plan === "standard"}
                standardHref={planHref(true)}
                customHref={planHref(false)}
              />
            </Suspense>
            <DecisionValuesNotice
              decisionSourceName={describeSource(registry, decisionSource)}
              readerSourceName={readerSourceName}
              className="mt-6"
            />
            </>
            )}
          </div>
          {sellBeside && (
            <aside
              aria-label="Personal Team Review"
              className="hidden xl:sticky xl:top-20 xl:mt-6 xl:block xl:self-start"
            >
              <ReviewRail
                teamName={team.teamName}
                sleeperLeagueId={sleeperLeagueId}
                rosterId={offerRosterId}
                linkUsername={linkUsername}
                products={offer.products}
                availability={offer.availability}
                settings={offer.settings}
              />
            </aside>
          )}
        </div>
      </div>
    </LeagueShell>
  );
}

type ShareMode =
  /** Before the paywall: anyone may share any team's picture and page. */
  | { kind: "open" }
  /** Beacon Plus: the picture alone, at a signed address. */
  | { kind: "signed"; imageHref: string }
  | { kind: "none" };

function BlueprintShare({
  share,
  view,
  canonical,
  sleeperLeagueId,
  linkUsername,
  customized,
}: {
  /** The member's choices shaped the page, and the picture does not show them. */
  customized: boolean;
  share: ShareMode;
  view: BlueprintView;
  canonical: string;
  sleeperLeagueId: string;
  linkUsername: string | null;
}) {
  if (share.kind === "none") return null;
  const standardNote = customized ? " The picture shows the standard plan, without your choices." : "";
  const picture = {
    id: "blueprint-share",
    imageDescription: describeBlueprint(view),
    imageAriaLabel: `Copy image: ${view.header.teamName}'s Game Plan, as a picture on the clipboard`,
    imageLinkAriaLabel: `Copy image link: a web address for ${view.header.teamName}'s Game Plan picture`,
  };
  if (share.kind === "signed") {
    return (
      <ShareStrip
        {...picture}
        imageHref={share.imageHref}
        helper={`Copy the picture itself or a link to it. Anyone with the link can see the picture, and it works for at least ${SHARE_PICTURE_DAYS} days. It stops sooner if your membership ends or you change your saved Sleeper account. This page opens only for this team's managers who have Beacon Plus.${standardNote}`}
      />
    );
  }
  const shareHref = `/api/og/blueprint/${sleeperLeagueId}/${view.rosterId}/share${
    view.header.sourceSlug ? `?source=${encodeURIComponent(view.header.sourceSlug)}` : ""
  }`;
  return (
    <ShareStrip
      {...picture}
      {...(customized
        ? { helper: `Copy the picture itself, a link to the picture, or a link to this page.${standardNote}` }
        : {})}
      imageHref={shareHref}
      pageHref={withUsername(canonical, linkUsername)}
      pageNoun="Game Plan link"
      pageAriaLabel={`Copy page link: a web address for ${view.header.teamName}'s Game Plan`}
    />
  );
}

async function BlueprintBody({
  leagueId,
  league,
  rosterId,
  chosenByDefault,
  teamName,
  avatars,
  sourceSlug,
  resynced,
  linkUsername,
  linkSource,
  canonical,
  own,
  share,
  prefetched,
  offer,
  included,
  member,
  standard,
  standardHref,
  customHref,
}: {
  member: MemberChoices;
  /** ?plan=standard: the member asked to see the plan without their choices. */
  standard: boolean;
  standardHref: string;
  customHref: string;
  /** A member's unused included review code, shown atop section 13. */
  included: { reviewName: string; code: string } | null;
  leagueId: string;
  league: Extract<Awaited<ReturnType<typeof getSyncedLeague>>, { status: "ok" }>["league"];
  rosterId: number;
  chosenByDefault: boolean;
  teamName: string;
  /** Each team's picture id, by roster id. */
  avatars: TeamAvatars;
  sourceSlug: string | null;
  resynced: boolean;
  linkUsername: string | null;
  /** The reader's own `source` address parameter, for links only. */
  linkSource: string | null;
  canonical: string;
  /** The reader's own team. */
  own: boolean;
  share: ShareMode;
  prefetched: LoadBlueprintArgs["prefetched"];
  /** The offer to sell in section 13, or null when the placement is off. */
  offer: OfferState | null;
}) {
  const admin = createAdminClient();
  const [result, settings, marketSettings] = await Promise.all([
    loadBlueprint({ admin, league, rosterId, sourceSlug, resynced, prefetched }),
    loadLeagueBlueprintSettings(admin),
    loadMarketSignalSettings(admin),
  ]);

  if (result.kind === "no-coverage") {
    return (
      <div className="mt-6">
        <Panel eyebrow="Game Plan" title="No values for this format">
          <p className="text-sm leading-relaxed text-ink-muted">
            {result.context.sourceDisplay} has no values for this league&apos;s format. Pick another source in the header.
          </p>
        </Panel>
      </div>
    );
  }
  if (result.kind === "rate-limited") {
    return (
      <div className="mt-6">
        <ChoicesResult outcome="refused" />
        <Panel eyebrow="Game Plan" title="Try again in a minute">
          <p className="text-sm leading-relaxed text-ink-muted">
            Too many Game Plans were built from here in the last minute.
          </p>
        </Panel>
      </div>
    );
  }
  if (result.kind === "failed") {
    if (result.reason === "empty-roster") {
      return (
        <div className="mt-6">
          <Panel eyebrow="Game Plan" title="No Game Plan for this team">
            <p className="text-sm leading-relaxed text-ink-muted">{result.message}</p>
          </Panel>
        </div>
      );
    }
    return (
      <div className="mt-6">
        <ChoicesResult outcome="refused" />
        <Panel eyebrow="Game Plan" title="The Game Plan could not be built">
          <p className="text-sm leading-relaxed text-ink-muted">
            Something went wrong reading this league&apos;s numbers. Reload the page to try again.
          </p>
        </Panel>
      </div>
    );
  }

  // The member's choices are laid over the shared plan here and nowhere else.
  // The grade, standing, ranks and values stay the shared row's.
  const dynasty = isDynastyLeague(league);
  const plan: PersonalPlan =
    member.kind === "ready" && !standard
      ? await loadPersonalPlan({
          admin,
          league,
          rosterId,
          season: String(league.season ?? new Date().getUTCFullYear()),
          context: result.context,
          shared: result.view,
          current: result.kind !== "stale",
          userId: member.userId,
          choices: member.choices,
          passedKeys: member.passedKeys,
        })
      : { kind: "standard" };
  const customized = plan.kind === "personal";
  const view = plan.kind === "personal" ? plan.view : result.view;
  let notice: ChoicesNoticeState | null = null;
  if (member.kind === "failed") notice = { kind: "unavailable", reason: "unreadable" };
  if (member.kind === "ready") {
    const summary = describeChoices(member.choices, member.passedKeys.length, dynasty);
    if (plan.kind === "unavailable") notice = plan;
    else if (plan.kind === "personal" && summary) notice = { kind: "applied", summary };
    else if (standard && !(isEmptyChoices(member.choices) && member.passedKeys.length === 0)) notice = { kind: "standard" };
  }
  const outcome: ChoicesOutcome =
    notice?.kind === "unavailable"
      ? "unavailable"
      : notice?.kind === "standard"
        ? "standard"
        : result.kind === "stale"
          ? "refused"
          : "applied";
  const chosen = customized && dynasty && member.kind === "ready" ? member.choices.direction : null;
  const chosenPlan = chosen ? `This follows the plan you chose: ${chosen === "compete" ? "competing" : "rebuilding"}.` : null;
  // The calls and priorities follow a saved direction all year. The deals stop
  // following it once this team's games are done.
  const dealsPlan =
    chosen && view.directionNotInDeals
      ? "Your games are done for this season, so these deals are ranked on value whichever direction you saved."
      : chosenPlan;
  const bands: [number, number] = [settings.activity.lowBelow, settings.activity.highAbove];
  const T = view.header.teamCount;
  // Draft capital is graded in dynasty only; elsewhere the section is
  // left out, not shown empty. Numbers follow the sections that are drawn.
  const showCapital = gradesDraftCapital(view.header.leagueKind) && view.capital !== null;
  let n = 0;
  const num = () => String(++n).padStart(2, "0");
  return (
    <>
      {result.kind === "stale" && (
        <p role="status" className="mt-6 text-sm text-ink">
          {result.reason === "failed"
            ? "The latest rebuild failed; showing the previous Game Plan."
            : "Too many Game Plans were built from here in the last minute; showing the previous Game Plan."}{" "}
          As of {formatEastern(view.generatedAt)}.
        </p>
      )}
      {member.kind !== "none" && <ChoicesResult outcome={outcome} />}
      {notice && <ChoicesNotice state={notice} noun="plan" standardHref={standardHref} customHref={customHref} />}
      <Sheet labelledBy={BLUEPRINT_TITLE_ID} contained>
        <Letterhead view={view} own={own}>
          {/* The picture is drawn from the shared plan, so it is described from it too. */}
          <BlueprintShare
            share={share}
            view={result.view}
            canonical={canonical}
            sleeperLeagueId={leagueId}
            linkUsername={linkUsername}
            customized={customized}
          />
        </Letterhead>
        <StandingPanel view={view} number={num()} />
        <PrioritiesPanel priorities={view.priorities} number={num()} chosenPlan={chosenPlan} />
        <CallsPanel view={view} bands={bands} linkUsername={linkUsername} linkSource={linkSource} signalWindowDays={marketSettings.windowDays} number={num()} chosenPlan={chosenPlan} customized={customized} avatars={avatars} />
        <StrategyPanel
          view={view}
          linkUsername={linkUsername}
          linkSource={linkSource}
          number={num()}
          canPass={member.kind === "ready" && !standard}
          passes={member.kind === "ready" ? { keys: member.passedKeys, applied: plan.kind !== "unavailable" } : null}
          chosenPlan={dealsPlan}
          avatars={avatars}
          leftOut={customized && member.kind === "ready" && member.choices.neverTradeWithRosterIds.length > 0}
        />
        <GradeRings grades={view.grades} teamCount={T} number={num()} />
        <LineupTable view={view} number={num()} />
        <DepthLists view={view} number={num()} />
        <SharesPanel view={view} number={num()} />
        <AgeChart age={view.age} number={num()} />
        <MoversPanel view={view} number={num()} />
        <SpotlightCard view={view} number={num()} />
        {showCapital && <CapitalPanel view={view} number={num()} />}
        {offer && (
          <ReviewOfferSection
            number={num()}
            teamName={teamName}
            sleeperLeagueId={leagueId}
            rosterId={chosenByDefault ? null : rosterId}
            linkUsername={linkUsername}
            products={offer.products}
            availability={offer.availability}
            settings={offer.settings}
            included={included}
          />
        )}
        <footer
          aria-labelledby="bp-notes"
          className="ss-sheet-section border-t border-line py-8"
        >
          <h2 id="bp-notes" className="ss-display text-[28px] text-ink">
            How this is read
          </h2>
          <div className="min-w-0 max-w-3xl space-y-1.5 text-sm leading-relaxed text-ink-muted">
            <p>
              {view.header.formatDisplay} values by {view.header.sourceDisplay}.
              {view.header.pickSourceDisplay ? ` Draft pick values powered by ${view.header.pickSourceDisplay}.` : ""}
            </p>
            <p>Defenders carry no market value and receive no call.</p>
            <p>Grades are league relative: 10 is the best of {T} teams.</p>
            <p>
              Market signals compare each player with his own last {marketSettings.windowDays} days of {view.header.sourceDisplay} values.
            </p>
            <p>Trade shapes never send a Build around player, so the plan and the trades agree.</p>
            <p>Prepared {formatEastern(view.generatedAt)} by FF Beacon, ffbeacon.com. Not a promise about any player; the league&apos;s numbers as they stand.</p>
          </div>
        </footer>
      </Sheet>
    </>
  );
}
