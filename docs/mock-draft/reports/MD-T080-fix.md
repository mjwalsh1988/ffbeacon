MD-T080 fix report

Files changed
- lib/ranking-boards/load-board.ts
- lib/ranking-boards/load-board.test.ts

Final exported signatures
```ts
export type BoardAccess = { kind: "owner"; userId: string } | { kind: "published" };

export type BoardWithPlayers =
  | { status: "ok"; board: LoadedBoard; players: LoadedBoardPlayer[] }
  | { status: "not_found" };

export async function loadBoardWithPlayers(
  boardId: string,
  access: BoardAccess,
  client: Client,
): Promise<BoardWithPlayers>;

export async function listBoardsForUser(userId: string, client: Client): Promise<BoardListEntry[]>;
export function describeBoardMismatch(
  board: Pick<BoardSummary, "scope" | "format">,
  roomFormat: BoardFormat,
): string | null;
```

BoardSummary no longer has ownerId. LoadedBoardPlayer is Omit<BoardPlayer, "rowId"> plus rankPosition.

Findings
- 5: access is checked inside the loader. Published needs a mock_draft_public_boards row, a publisher who owns the board, and hasPermissionForUser(publisher, "mock_draft.publish_board"). Every refusal is { status: "not_found" }.
- 6: no user id or row id in results. A published board's name is the public label.
- 7: a repeated player throws "ranking board changed while it was being read, try again".
- 8: done. listBoardsForUser uses the embedded count, one request per page of boards.

Decisions
- The not-found result replaces null, as the brief asked for a typed result.
- An owner check with an empty userId is refused without a query.

For callers
- "published" needs the admin client (the table is service role only). A signed-in client gets a thrown read error.
- A boardId that is not a uuid makes the database read throw, so validate it in the route.

Checks
- npx tsc --noEmit -p . clean
- npx eslint on both files clean
- npx vitest run lib/ranking-boards: 9 files, 108 tests passed

Unverified: the embedded count and published reads were not run against the live database (the count form is the one app/my-beacon/rankings/page.tsx already uses).
