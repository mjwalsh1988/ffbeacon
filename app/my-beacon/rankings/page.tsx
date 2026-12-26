import { suspendedPage } from "@/lib/account-tracking/reader-access";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Layers } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import {
  isBoardScope,
  scopeDescription,
  scopeLabel,
  type BoardScope,
} from "@/lib/ranking-boards";
import { CreateBoardForm } from "./create-board-form";
import { DeleteBoardButton } from "./delete-board-button";
import { BoardUsagePanel } from "@/components/membership/board-usage-panel";
import { GamePlanAheadNotice, loadGamePlanNoticeDate } from "@/components/membership/game-plan-ahead-notice";
import { loadMonthlyPrice } from "@/lib/membership/game-plan-gate";
import { loadBoardLimit, loadBoardOffer } from "@/lib/membership/board-limit";
import { boardsToDelete, canAddBoard, LIMIT_UNREAD_PAGE, type BoardUsage } from "@/lib/membership/board-usage";
import { boardCostSentence } from "@/lib/membership/copy";

export const metadata: Metadata = {
  title: "My Rankings",
  description:
    "Build your own custom player ranking boards. Rank everyone, or go position by position, with optional tiers.",
};

type BoardSummary = {
  id: string;
  name: string;
  scope: BoardScope;
  includesDefenders: boolean;
  tiers_enabled: boolean;
  playerCount: number;
  updated_at: string;
};

export default async function MyRankingsPage() {
  const blocked = await suspendedPage();
  if (blocked) return blocked;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data, error: listError }, limit] = await Promise.all([
    supabase
      .from("user_ranking_boards")
      .select(
        "id, name, scope, includes_defenders, tiers_enabled, updated_at, user_ranking_board_players(count)",
      )
      .eq("user_id", user!.id)
      .order("created_at", { ascending: true }),
    loadBoardLimit(),
  ]);
  if (listError) console.error("[rankings] list boards failed", listError.code, listError.message);

  const boards: BoardSummary[] = (data ?? []).map((row) => {
    const countRel = row.user_ranking_board_players as unknown as
      | { count: number }[]
      | null;
    return {
      id: row.id,
      name: row.name,
      scope: isBoardScope(row.scope) ? row.scope : "overall",
      includesDefenders: row.includes_defenders,
      tiers_enabled: row.tiers_enabled,
      playerCount: countRel?.[0]?.count ?? 0,
      updated_at: row.updated_at,
    };
  });

  // The limit shows only while it is sold; otherwise the page is as it was.
  const usage: BoardUsage | null =
    limit && limit.plan !== "everyone" && !listError ? { ...limit, count: boards.length } : null;
  const offer = usage ? await loadBoardOffer(usage) : null;
  const monthlyPrice = offer === "buy" ? await loadMonthlyPrice() : null;
  const aheadDate =
    limit?.plan === "everyone" ? await loadGamePlanNoticeDate(new Date(), "ranking-boards") : null;
  const locked = usage !== null && boardsToDelete(usage) > 0;
  const canCreate = !listError && limit !== null && (!usage || canAddBoard(usage));

  return (
    <div className="space-y-12">
      {aheadDate && limit && (
        <GamePlanAheadNotice
          startDate={aheadDate}
          sentence={boardCostSentence("before", aheadDate, limit) ?? undefined}
        />
      )}
      <section aria-labelledby="rankings-intro-heading" className="ss-section">
        <div className="max-w-2xl">
          <SectionEyebrow>Your boards</SectionEyebrow>
          <h2
            id="rankings-intro-heading"
            className="ss-display mt-2 text-[28px] sm:text-[32px]"
          >
            Rank players your way.
          </h2>
          <p className="mt-4 text-[17px] leading-relaxed text-ink-muted">
            Build an overall board ranking every active player, or position
            specific boards, or both. Drag players around or use the move
            buttons, and draw tier lines whenever you want them. Or skip the
            dragging and{" "}
            <Link
              href="/tools/custom-rankings"
              className="ss-link font-medium text-violet-ink"
            >
              build your rankings by comparing players two at a time
            </Link>
            .
          </p>
        </div>

        {canCreate && (
          <div className="mt-6">
            <CreateBoardForm />
          </div>
        )}
        {limit === null && <p className="mt-6 text-base text-ink">{LIMIT_UNREAD_PAGE}</p>}
      </section>

      {usage && <BoardUsagePanel usage={usage} offer={offer} monthlyPrice={monthlyPrice} onBoardList />}

      <section aria-labelledby="board-list-heading" className="ss-section">
        <SectionEyebrow>Saved boards</SectionEyebrow>
        <h2
          id="board-list-heading"
          tabIndex={-1}
          className="ss-display mt-2 text-[28px] sm:text-[32px]"
        >
          {listError
            ? "Your boards did not load"
            : boards.length === 0
              ? "No boards yet."
              : `${boards.length} board${boards.length === 1 ? "" : "s"}`}
        </h2>

        {listError ? (
          <p className="mt-6 text-base text-ink">
            We could not read your boards right now. Nothing has been deleted. Reload this page to try again.
          </p>
        ) : boards.length === 0 ? (
          // Both sentences point at the create form, so they go when it does.
          canCreate && (
          <div className="mt-6">
            <p className="text-[17px] font-bold text-ink">
              Create your first ranking board above.
            </p>
            <p className="mt-1 text-base leading-normal text-ink-muted">
              Pick &quot;Overall&quot; to rank everyone, or choose a single
              position to focus on one spot. The quickest way to fill one is
              the{" "}
              <Link
                href="/tools/custom-rankings"
                className="ss-link font-medium text-violet-ink"
              >
                custom rankings builder
              </Link>
              , which asks you about two players at a time.
            </p>
          </div>
          )
        ) : (
          <ul role="list" className="mt-6">
            {boards.map((board) => (
              <li key={board.id} className="border-b border-line-soft py-4 last:border-b-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="ss-tag ss-tag-ink">
                        {scopeLabel(board.scope, board.includesDefenders)}
                      </span>
                    </span>
                    <h3 className="mt-3 truncate text-xl font-bold text-ink">
                      {board.name}
                    </h3>
                    <p className="mt-1 text-sm text-ink-muted">
                      {scopeDescription(board.scope, board.includesDefenders)}
                    </p>
                  </div>
                  <DeleteBoardButton boardId={board.id} boardName={board.name} />
                </div>

                <dl className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
                  <div className="flex items-center gap-1.5">
                    <dt className="sr-only">Players ranked</dt>
                    <dd>
                      <span className="ss-fig font-semibold text-ink">
                        {board.playerCount}
                      </span>{" "}
                      player{board.playerCount === 1 ? "" : "s"}
                    </dd>
                  </div>
                  {board.tiers_enabled && (
                    <div className="flex items-center gap-1.5">
                      <Layers aria-hidden="true" className="h-3.5 w-3.5" />
                      Tiers shown
                    </div>
                  )}
                </dl>

                <Link
                  href={`/my-beacon/rankings/${board.id}`}
                  className="ss-btn ss-btn-outline ss-btn-sm mt-3"
                  aria-label={`${locked ? "Open" : "Open and edit"} board ${board.name}`}
                >
                  Open board
                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

    </div>
  );
}

function SectionEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="ss-kicker">
      {children}
    </p>
  );
}
