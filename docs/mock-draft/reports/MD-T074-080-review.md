MD-T074 and MD-T080 review report

Checks run: npx tsc --noEmit -p . clean. npx eslint on the seven files clean. npx vitest run lib/membership lib/ranking-boards: 55 files, 1304 tests passed. One read-only SQL query on the live settings, products, board policies and formats.

MD-T074 findings

1. Medium. lib/membership/access.ts:167-206 (rule used by the new key). A person with the Staff role is not let in.
   What is wrong: plan 12.19 says staff and admins always have access "through the same rule the other features use". That rule reads only user_preferences.is_admin. Roles from migration 0454 are not read.
   Failure case: after 2027-02-01 a Staff role holder without is_admin and without a membership publishes a board with mock_draft.publish_board, then is refused their own board in a mock.
   Fix, in MD-T075: decide it on purpose. To meet 12.19, allow the Staff role for this key only, through lib/permissions and in one shared helper that both the route and the order control use. Do not widen the general rule without a decision, because that also opens the Game Plan to staff. The staff test in MD-T075 must use a role holder with is_admin false.

2. Medium, for MD-T077. The live products table holds a hardcoded benefit list the builder's sweep missed: products.features for beacon-plus-monthly, beacon-plus-yearly and beacon-plus-season. All three name only the Game Plan. They are data, edited at /admin/orders/products.
   Failure case: every code surface gains the new line and the plan lists still leave it out.
   Fix: add the line to all three products as part of MD-T077.

3. Medium, for MD-T077. The live settings row has no "features" key at all, so the new switch resolves to ON and the paywall for it starts by itself on 2027-02-01.
   Failure case: the mock draft ships before MD-T077 and boards become paid on that date while no selling page or Terms text says so.
   Fix: MD-T077 ships with, or before, the first release that offers boards in a mock. The default itself follows 12.19.

4. Low, for MD-T075 and MD-T076. lib/membership/access.ts:204. hasFeatureAccessForUser, which 12.19 names, turns a failed read into "no".
   Failure case: a paying member whose membership read fails is shown an offer to buy what they have.
   Fix: the route calls readFeatureAccessForUser. "no" gets the offer. "unknown" is still refused, with "We could not check your membership. Try again."

Parallel lists that do not read the registry, all for MD-T077
- In the builder's list and confirmed: lib/membership/copy.ts, plus-page.ts, plus-page-view.tsx (32 and 80), app/plus/page.tsx (11 and 36), plus-home-offer.tsx, plus-home-strip.tsx, plus-overview-block.tsx, plus-cockpit-line.tsx, member-status-panel.tsx, locked-game-plan.tsx, lib/legal/membership-facts.ts, app/terms/page.tsx, lib/llms/llms-txt.ts (148).
- Missing from the builder's list:
  - products.features rows (finding 2).
  - lib/membership/ad-state.ts: loadMembershipCost (53) and loadBoardBenefit (75) build the cost and benefit text from two keys by name. Their users include app/about/page.tsx, app/contact/page.tsx, app/llms.txt/route.ts, app/llms-full.txt/route.ts and app/my-beacon/membership/page.tsx (281).
  - lib/membership/plus-page.ts:450, the "What stays free?" answer. It says the draft room is free and that Beacon Plus covers only the Game Plan and the board limit.
  - lib/llms/context.ts:31, which says what is free.
- lib/email/membership-emails.ts lists no benefits. Its board line is about boards kept over the free limit, so it needs no change.

MD-T080 findings

5. Medium. lib/ranking-boards/load-board.ts:104. loadBoardWithPlayers takes any board id and any client, and only a header comment says to check access.
   Failure case: the import route passes the board id from the request with the admin client and forgets the check. Any signed-in member can then read any private board by id. Published boards need the admin client (10.4), so that client will be in use beside this call.
   Fix: make the caller state the expected access, checked inside the loader. There are no callers yet, so the change is free now.

   ```ts
   export type BoardAccess =
     | { kind: "owner"; userId: string }
     | { kind: "published" };

   export async function loadBoardWithPlayers(
     boardId: string,
     access: BoardAccess,
     client: Client,
   ): Promise<BoardWithPlayers | null>;
   ```

   "owner" adds .eq("user_id", access.userId) to the board read. "published" requires a mock_draft_public_boards row for the board whose publisher_id equals the board's user_id, and hasPermissionForUser(publisher, "mock_draft.publish_board") still true, as the header of migration 0463 requires. Any miss returns null, the same answer as a board that is not there. Add a test for another member's board, an unpublished board, and a publisher who lost the permission. listBoardsForUser already filters by user id; its header should say userId comes from the session, never the request.

6. Medium. load-board.ts:38, 82 and 137. The results carry fields a browser should not get.
   Failure case: a route returns the staff board result as is and sends the publisher's auth user id to every member.
   What a caller must strip: ownerId from all three result types; rowId from players; and, for a published board, name (the owner's private board name; show the public label).
   Fix: drop ownerId from BoardSummary, since finding 5 makes it unnecessary for the check, and drop rowId from LoadedBoardPlayer. State the name rule in the header.

7. Low. load-board.ts:116. A board over 1,000 players is read in two requests by offset.
   Failure case: the member reorders the board in another tab between the two requests. One player comes back twice and another is missing, and the import stores that order. Boards can hold 2,000 players.
   Fix: throw when a playerId repeats, so the import can be tried again, and add a test.

8. Low. load-board.ts:166. The picker runs one count request per board, four at a time, so up to 100 boards is 100 requests. The counts are correct.
   Fix: optional. The embedded user_ranking_board_players(count) used in app/my-beacon/rankings/page.tsx:50 gives the same figures in one request.
