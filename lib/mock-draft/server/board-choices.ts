/**
 * The rows of the ranking board picker (plan sections 10.3, 10.4 and 12.19).
 *
 * Owns listing the caller's own boards and the boards staff offer, each with its
 * size, and what to show a member who may not use them. The answer has the setup
 * form's own prop names (design spec 3.6). It needs no room, because the setup form
 * asks too. Choosing a board is setOrder in member-view.ts, which checks access again
 * with the same rule (board-access.ts).
 *
 * The answer also carries each offered format's ADP date, so the setup page does
 * not wait for it before it draws.
 *
 * A row's mismatch is about positions only. The browser compares formatSlug with the
 * format in use, which can change in the setup form. Rows carry no account id.
 */

import "server-only";
import type { BoardOfferState } from "@/components/mock-draft/draft/plus-order-offer";
import type { SetupBoardRow, SetupStaffBoardRow } from "@/components/mock-draft/setup/setup-form";
import { loadAdReader, loadAdWindow } from "@/lib/membership/ad-state";
import { isBoardScope, type BoardScope } from "@/lib/ranking-boards";
import { describeBoardMismatch, listBoardsForUser } from "@/lib/ranking-boards/load-board";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllRowsInChunks } from "@/lib/supabase/fetch-all";
import { getKind } from "../kinds";
import { createPoolLoaders, readPoolAdpDate } from "../pool-loader";
import { listPublishedBoards } from "../public-boards";
import type { AdpDates } from "../types";
import type { RoomCaller } from "./access";
import { readBoardAccess } from "./board-access";
import { claimSlot } from "./limits";
import { attempt, ok, refuse, type AdminClient, type RoomResult } from "./results";

export interface BoardChoices {
  boardOffer: BoardOfferState;
  /** Both lists are null unless boardOffer is "member". */
  myBoards: SetupBoardRow[] | null;
  staffBoards: SetupStaffBoardRow[] | null;
  /** Words for the picker when membership could not be read. */
  boardsProblem: string | null;
  /**
   * Always sent by the server. Null: none could be read. The browser leaves it
   * out while it waits.
   */
  adpDates?: AdpDates | null;
}

const UNREAD = "Your boards could not be read. Try again later.";

const scopeNote = (scope: BoardScope) =>
  describeBoardMismatch({ scope, format: null }, { slug: "", displayName: "" });

async function readMine(admin: AdminClient, userId: string): Promise<SetupBoardRow[]> {
  const boards = await listBoardsForUser(userId, admin);
  return boards.map((board) => ({
    boardId: board.id,
    name: board.name,
    formatSlug: board.format?.slug ?? null,
    formatName: board.format?.displayName ?? null,
    scope: board.scope,
    includesDefenders: board.includesDefenders,
    playerCount: board.playerCount,
    updatedAt: board.updatedAt,
    mismatch: scopeNote(board.scope),
  }));
}

async function readStaff(admin: AdminClient): Promise<SetupStaffBoardRow[]> {
  const offered = await listPublishedBoards();
  // The offer list has no scope, size or format slug.
  const details = await fetchAllRowsInChunks(
    "offered board details",
    offered.map((board) => board.boardId),
    (chunk, from, to) =>
      admin
        .from("user_ranking_boards")
        .select("id, scope, includes_defenders, format_configs(slug), user_ranking_board_players(count)")
        .in("id", chunk)
        .order("id", { ascending: true })
        .range(from, to),
  );
  const byId = new Map(details.map((row) => [row.id, row]));
  return offered.flatMap((board) => {
    const row = byId.get(board.boardId);
    // Deleted between the two reads.
    if (!row) return [];
    const scope = isBoardScope(row.scope) ? row.scope : "overall";
    const counted = row.user_ranking_board_players as unknown as { count: number }[] | null;
    return [
      {
        boardId: board.boardId,
        name: board.label,
        formatSlug: row.format_configs?.slug ?? null,
        formatName: board.formatName,
        scope,
        includesDefenders: row.includes_defenders,
        playerCount: counted?.[0]?.count ?? null,
        updatedAt: board.changedAt,
        mismatch: scopeNote(scope),
        publisher: { name: board.publisherName, badge: board.publisherBadge },
      },
    ];
  });
}

/** A date that fails is null, apart from a format with none. It never rejects. */
async function readAdpDates(admin: AdminClient): Promise<AdpDates | null> {
  try {
    const formats = await getKind("dynasty-startup")!.formats(createPoolLoaders(admin));
    const dates = await Promise.all(
      formats.map(({ slug }) =>
        readPoolAdpDate(admin, slug).then(
          (date) => (date === null ? [] : [[slug, date] as const]),
          (error) => {
            console.error("[mock draft] ADP date not read", error);
            return [[slug, null] as const];
          },
        ),
      ),
    );
    return Object.fromEntries(dates.flat());
  } catch (error) {
    console.error("[mock draft] formats not read for the ADP dates", error);
    return null;
  }
}

/** For a member without access. The order is loadBoardOffer's (lib/membership/board-limit.ts). */
async function readOffer(): Promise<BoardOfferState> {
  const reader = await loadAdReader();
  if (reader === "member" || reader === "pending") return "membership";
  return reader === "sell" && (await loadAdWindow(new Date(), "mock-draft-boards")) ? "buy" : "none";
}

export function readBoardChoices(caller: RoomCaller): Promise<RoomResult<BoardChoices>> {
  return attempt("read board choices", async () => {
    if (!caller.settings.feature.enabled) return refuse("feature_off");
    const limited = await claimSlot("boards", caller.userId);
    if (limited) return limited;

    const admin = createAdminClient();
    const dates = readAdpDates(admin);
    const answer = await readBoardAccess(caller.userId);
    if (answer !== "yes") {
      const unknown = answer === "unknown";
      return ok<BoardChoices>({
        boardOffer: unknown ? "unknown" : await readOffer(),
        myBoards: null,
        staffBoards: null,
        boardsProblem: unknown ? UNREAD : null,
        adpDates: await dates,
      });
    }
    const [myBoards, staffBoards] = await Promise.all([readMine(admin, caller.userId), readStaff(admin)]);
    return ok<BoardChoices>({ boardOffer: "member", myBoards, staffBoards, boardsProblem: null, adpDates: await dates });
  });
}
