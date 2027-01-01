import { suspendedPage } from "@/lib/account-tracking/reader-access";
import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, GitCompare } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getActiveFormats, getAvailableSources, pickDefaultSource } from "@/lib/source";
import { resolveFormatSlug } from "@/lib/preferences";
import {
  isBoardScope,
  readSleeperId,
  scopeLabel,
  type BoardPlayer,
  type BoardScope,
} from "@/lib/ranking-boards";
import { loadBeaconComparison } from "@/lib/ranking-boards/beacon-comparison";
import { loadCommunityComparison } from "@/lib/ranking-boards/community-comparison";
import { isSinglePositionScope } from "@/lib/ranking-boards";
import { loadRankingBuilderSettings } from "@/lib/ranking-boards/settings";
import { createAdminClient } from "@/lib/supabase/server";
import { BoardEditor } from "./board-editor";
import { CommunityPanel } from "./community-panel";
import { MockDraftOfferPanel } from "./mock-draft-offer-panel";
import { defaultOfferLabel } from "@/lib/mock-draft/offer-label";
import { publishedLabel } from "@/lib/mock-draft/public-boards";
import { hasPermission } from "@/lib/permissions/check";
import { resolveUserIdentities } from "@/lib/user-identity";
import { ReadOnlyBoard } from "@/components/ranking-boards/read-only-board";
import { GetPlusLink } from "@/components/membership/get-plus-link";
import { loadBoardOffer, loadBoardUsage } from "@/lib/membership/board-limit";
import { boardsToDelete, LIMIT_UNREAD_PAGE, lockedSentence } from "@/lib/membership/board-usage";
import { SetBreadcrumbLabel } from "@/components/app-shell/breadcrumb-label";

export const metadata: Metadata = {
  title: "Ranking board",
};

type PlayerJoin = {
  slug: string;
  first_name: string;
  last_name: string;
  full_name: string | null;
  position: string;
  team: string | null;
  external_ids: Record<string, unknown> | null;
};

export default async function BoardEditorPage({
  params,
}: {
  params: Promise<{ boardId: string }>;
}) {
  const blocked = await suspendedPage();
  if (blocked) return blocked;

  const { boardId } = await params;
  const supabase = await createClient();

  // RLS scopes this to the owner; a non-owner (or bad id) gets no row.
  const { data: board } = await supabase
    .from("user_ranking_boards")
    .select(
      "id, user_id, name, scope, includes_defenders, tiers_enabled, tier_breaks, tier_labels, format_config_id, seed_source_slug, community_opt_out",
    )
    .eq("id", boardId)
    .maybeSingle();

  if (!board) {
    notFound();
  }

  const scope: BoardScope = isBoardScope(board.scope) ? board.scope : "overall";

  // Everything the page needs that does not depend on the player rows goes out
  // in one wave with them.
  const [playerRows, formats, registry, readerFormat, builderSettings, usage] = await Promise.all([
    // Paged: a board can hold more players than one request returns. A failed
    // page throws, because an editor opened on part of a board would save part
    // of a board.
    fetchAllRows("ranking board players", (from, to) =>
      supabase
        .from("user_ranking_board_players")
        .select(
          "id, player_id, rank_position, players!inner(slug, first_name, last_name, full_name, position, team, external_ids)",
        )
        .eq("board_id", boardId)
        .order("rank_position", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    getActiveFormats(supabase),
    getAvailableSources(supabase),
    resolveFormatSlug(supabase, undefined),
    loadRankingBuilderSettings(createAdminClient()),
    loadBoardUsage(supabase, board.user_id),
  ]);
  // Over the limit, or a limit that could not be read: the board can be read
  // and not edited, because every save would be refused.
  const readOnly = usage === null || boardsToDelete(usage) > 0;
  const offer = readOnly && usage !== null ? await loadBoardOffer(usage) : null;

  const initialPlayers: BoardPlayer[] = playerRows.map((row) => {
    const p = row.players as unknown as PlayerJoin;
    return {
      rowId: row.id,
      playerId: row.player_id,
      slug: p.slug,
      name: p.full_name ?? `${p.first_name} ${p.last_name}`,
      position: p.position,
      team: p.team,
      sleeperId: readSleeperId(p.external_ids),
    };
  });

  const tierLabels = (board.tier_labels ?? {}) as Record<string, string>;
  const boardFormat = formats.find((f) => f.id === board.format_config_id) ?? null;

  let communityFailed = false;
  const [beacon, community] = await Promise.all([
    loadBeaconComparison(supabase, {
      scope,
      boardFormatSlug: boardFormat?.slug ?? null,
      readerFormatSlug: readerFormat.slug,
    }),
    loadCommunityComparison({ scope, formatConfigId: board.format_config_id }).catch(
      (err: unknown) => {
        console.error("[ranking board] community comparison read failed", err);
        communityFailed = true;
        return null;
      },
    ),
  ]);

  // Source + format options for "Start from our rankings". Only sources that
  // actually publish rankings are offered.
  const rankingSources = registry.filter((s) => s.data_type.includes("rankings"));
  const importSources = rankingSources.map((s) => ({
    slug: s.slug,
    displayName: s.display_name,
    supportedFormatSlugs: s.supported_format_slugs,
  }));
  const importFormats = formats.map((f) => ({ slug: f.slug, displayName: f.display_name }));
  const defaultSourceSlug = board.seed_source_slug ?? pickDefaultSource(rankingSources);
  const communitySettings = {
    optOut: board.community_opt_out,
    minPlayers: isSinglePositionScope(scope)
      ? builderSettings.community.minPlayersSingle
      : builderSettings.community.minPlayersMulti,
    hasFormat: Boolean(board.format_config_id),
    formats: importFormats,
  };

  // Staff only. A failed read draws no switch, since its position would be a
  // guess.
  let offerState: { label: string | null; defaultLabel: string } | "failed" | null = null;
  if (await hasPermission("mock_draft.publish_board")) {
    try {
      const [label, identities] = await Promise.all([
        publishedLabel(board.id, board.user_id),
        resolveUserIdentities(createAdminClient(), [board.user_id], "public"),
      ]);
      offerState = {
        label,
        defaultLabel: defaultOfferLabel(identities.get(board.user_id)!.displayName),
      };
    } catch (err) {
      console.error("[ranking board] mock draft offer read failed", err);
      offerState = "failed";
    }
  }

  const offerPanel =
    offerState === "failed" ? (
      <p className="border-t border-line pt-4 text-base text-ink-muted">
        The mock draft setting for this board could not be loaded. Reload the page to try again.
      </p>
    ) : (
      offerState && (
        <MockDraftOfferPanel
          boardId={board.id}
          boardName={board.name}
          initialLabel={offerState.label}
          defaultLabel={offerState.defaultLabel}
        />
      )
    );

  return (
    <div className="space-y-8">
      {/* The last crumb is the board's name as saved, not its id. A rename in
          the editor shows up on the next load. */}
      <SetBreadcrumbLabel value={board.name} />
      <div>
        <Link
          href="/my-beacon/rankings"
          className="ss-link inline-flex min-h-11 items-center gap-1.5 text-base font-medium text-ink"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          All boards
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="ss-tag ss-tag-ink">
            {scopeLabel(scope, board.includes_defenders)}
          </span>
          {boardFormat && (
            <span className="ss-tag">
              {boardFormat.display_name}
            </span>
          )}
        </div>
        <p className="mt-3 text-base text-ink-muted">{beacon.note}</p>
        {communityFailed && !readOnly && (
          <p role="status" className="mt-2 text-base text-ink-muted">
            The community comparison could not be loaded just now. Reload the page to try again.
          </p>
        )}
        {/* Build by comparing: Beacon Ranker opened on this board, which
            re-checks it two players at a time from the top or a chosen rank. */}
        {!readOnly && (
          <Link
            href={`/tools/custom-rankings?board=${board.id}`}
            className="ss-btn ss-btn-violet mt-4"
          >
            <GitCompare aria-hidden="true" className="h-4 w-4" />
            Build by comparing
          </Link>
        )}
        {readOnly && (
          <div className="mt-4 max-w-[65ch] border-y border-line py-4">
            <p className="text-base leading-relaxed text-ink">
              {usage ? lockedSentence(usage) : LIMIT_UNREAD_PAGE}
            </p>
            {offer === "buy" && <GetPlusLink className="mt-3" />}
            {offer === "membership" && (
              <Link
                href={"/my-beacon/membership" as Route}
                className="ss-link mt-2 inline-flex min-h-11 items-center text-ink"
              >
                Open your membership
              </Link>
            )}
          </div>
        )}
      </div>

      {readOnly ? (
        <>
          <ReadOnlyBoard
            name={board.name}
            players={initialPlayers}
            tiersEnabled={board.tiers_enabled}
            tierBreaks={board.tier_breaks ?? []}
            tierLabels={tierLabels}
          />
          {/* Still usable on a locked board: a privacy choice, not an edit. */}
          <CommunityPanel
            boardId={board.id}
            initialOptOut={communitySettings.optOut}
            playerCount={initialPlayers.length}
            minPlayers={communitySettings.minPlayers}
            hasFormat={communitySettings.hasFormat}
            formats={communitySettings.formats}
            canSetFormat={false}
          />
          {offerPanel}
        </>
      ) : (
        <BoardEditor
          boardId={board.id}
          initialName={board.name}
          scope={scope}
          includesDefenders={board.includes_defenders}
          initialTiersEnabled={board.tiers_enabled}
          initialTierBreaks={board.tier_breaks ?? []}
          initialTierLabels={tierLabels}
          initialPlayers={initialPlayers}
          importSources={importSources}
          importFormats={importFormats}
          defaultSourceSlug={defaultSourceSlug}
          boardFormatSlug={boardFormat?.slug ?? null}
          comparisons={[beacon.comparison, community].filter(
            (c): c is NonNullable<typeof c> => c !== null,
          )}
          community={communitySettings}
          offerPanel={offerPanel}
        />
      )}
    </div>
  );
}
