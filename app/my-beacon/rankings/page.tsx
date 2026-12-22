import { suspendedPage } from "@/lib/account-tracking/reader-access";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Layers, Star } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import {
  isBoardScope,
  scopeDescription,
  scopeLabel,
  type BoardScope,
} from "@/lib/ranking-boards";
import { CreateBoardForm } from "./create-board-form";
import { DeleteBoardButton } from "./delete-board-button";
import {
  ProfileBoardsManager,
  type ProfileBoard,
} from "./profile-boards-manager";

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
  profileVisible: boolean;
  profileIsPrimary: boolean;
  profileSort: number;
  profileTopN: number | null;
};

export default async function MyRankingsPage() {
  const blocked = await suspendedPage();
  if (blocked) return blocked;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data } = await supabase
    .from("user_ranking_boards")
    .select(
      "id, name, scope, includes_defenders, tiers_enabled, updated_at, profile_visible, profile_is_primary, profile_sort, profile_top_n, user_ranking_board_players(count)",
    )
    .eq("user_id", user!.id)
    .order("created_at", { ascending: true });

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
      profileVisible: row.profile_visible,
      profileIsPrimary: row.profile_is_primary,
      profileSort: row.profile_sort,
      profileTopN: row.profile_top_n,
    };
  });

  const profileBoards: ProfileBoard[] = boards.map((board) => ({
    id: board.id,
    name: board.name,
    scope: board.scope,
    includesDefenders: board.includesDefenders,
    playerCount: board.playerCount,
    profileVisible: board.profileVisible,
    profileIsPrimary: board.profileIsPrimary,
    profileSort: board.profileSort,
    profileTopN: board.profileTopN,
  }));

  return (
    <div className="space-y-12">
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

        <div className="mt-6">
          <CreateBoardForm />
        </div>
      </section>

      <section aria-labelledby="board-list-heading" className="ss-section">
        <SectionEyebrow>Saved boards</SectionEyebrow>
        <h2
          id="board-list-heading"
          className="ss-display mt-2 text-[28px] sm:text-[32px]"
        >
          {boards.length === 0
            ? "No boards yet."
            : `${boards.length} board${boards.length === 1 ? "" : "s"}`}
        </h2>

        {boards.length === 0 ? (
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
                      {board.profileIsPrimary ? (
                        <span className="ss-tag ss-tag-violet inline-flex items-center gap-1">
                          <Star aria-hidden="true" className="h-3 w-3 fill-current" />
                          Primary
                        </span>
                      ) : board.profileVisible ? (
                        <span className="ss-tag">On profile</span>
                      ) : null}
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
                  aria-label={`Open and edit board ${board.name}`}
                >
                  Open board
                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {boards.length > 0 && (
        <ProfileBoardsManager initialBoards={profileBoards} />
      )}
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
