# MD-T093 final security review

No high findings. 2 medium, 4 low. Found by reading the code and the live catalog. None
was reproduced in a running room.

## Medium

M1. A person the room owner removes can come straight back.
- Where: lib/mock-draft/server/seats.ts takeSeat (claimLiveSeatSlot runs only when
  room.status is not "lobby") and openSeat; mock_draft_claim_seat and
  mock_draft_vacate_seat in migration 0468. Nothing records that the owner took the team
  away, and mute stops chat only.
- Case, lobby: the owner opens Jo's team and Jo takes it again at once. The only limit is
  60 room actions a minute, shared by taking and leaving.
- Case, live: Jo may come back 3 times every 10 minutes, for as long as the draft lasts.
  If that team is on the clock, each return restarts the clock. With no timer the draft
  waits for Jo until the owner picks for the team or opens it again. The owner's only way
  to end it is to close the room.
- Fix now, no migration: claim a seat slot in the lobby too. Add
  LOBBY_SEAT_LIMIT = { bucket: "mock-draft-lobby-seat", max: 10, windowSeconds: 600 } to
  limits.ts, with the room id in the bucket as claimLiveSeatSlot does, and claim it in
  takeSeat when the status is "lobby", after the already_seated and seat_taken checks.
- Full fix, needs a migration and the owner's yes: add removed_at timestamptz to
  mock_draft_member_views. mock_draft_vacate_seat sets it for the seat's member when
  p_action is "open". mock_draft_claim_seat answers a new refusal, removed_by_owner, when
  it is set. Add the sentence to DATABASE_MESSAGES in results.ts. The question for the
  owner: does removing someone keep them out of that room for good? If yes, they can
  still watch where watching is on.

M2. The word filter has no words in it, and mock drafts are switched on.
- Where: the live mock_draft_settings row. blockedWords is [] and feature.enabled is true.
  The code default is also an empty list (settings-rules.ts defaultMockDraftSettings).
- Case: at launch every word is allowed in chat, team names, room names and on the public
  draft card, which anyone can open. The filter code itself works.
- Fix: before the push, the owner fills the list at /admin/mock-draft. It matches inside
  longer words, so short entries stop ordinary words. No code change. This belongs on the
  launch list (MD-T121).

## Low

L1. A name with a blocked word still shows when its owner has no team.
- Where: lib/mock-draft/server/access.ts actorName, and read-room.ts readOwner. Both send
  memberName() as it is. Seats, chat, the member card, the default room name and the public
  card all check it with hasBlockedWord first.
- Case: an account's public name holds a blocked word. Its owner makes a room and takes no
  team. Everyone in the lobby reads "Waiting for {name} to start", and each pause, resume
  and owner pick carries the name in its event.
- Fix: in both places keep the name only when
  !settings.blockedWordsUnreadable && !hasBlockedWord(name, settings.blockedWords).
  Otherwise treat it as null. Both callers already have words for null ("the room owner",
  "FF Beacon staff"). RoomAccess carries settings. Test each.

L2. A muted member can still write to the room through the team name.
- Where: seats.ts renameSeat and takeSeat (teamName). Neither asks isMutedInRoom.
- Case: the owner mutes Jo. Jo renames the team up to 60 times a minute, 30 characters each
  time, and every screen shows it. Renames are not read aloud.
- Fix: in renameSeat, after the seat check, when changes.teamName is a non-empty string and
  await isMutedInRoom(admin, room, caller.userId), return refuse("muted", { message: "You
  are muted in this room, so you cannot change your team name." }). In takeSeat drop the
  team name for a muted member. Clearing a name stays allowed.

L3. A draft card's address can still reach Google Analytics through Back and Forward.
- Where: components/google-analytics-library.tsx. MD-T111-fix.md lists this path as not
  covered.
- Case: someone opens a card, follows a site link on it (a player, or /tools/mock-draft),
  presses Back, then Forward. Google's library loaded on the second page and stays loaded,
  so the page view sent on Forward may carry the card's address as page_referrer. Not
  reproduced, because the library runs only on the live site.
- Fix: a page load that has shown a card never loads the library. Cards are only opened by
  a full page load, so the library is never there first. In GoogleAnalyticsLibrary:

```tsx
/** Set once this page load has shown a public draft card. */
let sawDraftCard = false;

// in the component, before the existing return null
if (typeof window !== "undefined" && pathname.startsWith("/draft-card/")) sawDraftCard = true;
if (!on || sawDraftCard || isUnmeasuredPath(pathname)) return null;
```

  The cost is that the rest of that visit is not counted until the next full page load.
  Test: render with a card path, then with /rankings, and expect no script.

L4. Room codes are recorded by Google Analytics, Speed Insights and client error reports,
and the privacy page does not say so.
- Where: lib/analytics.ts isUnmeasuredPath, components/measured-speed-insights.tsx and
  lib/client-errors/diagnostics.ts cover /draft-card/ only. app/privacy/page.tsx, the
  Google Analytics paragraph, names league pages and Manager Pulse as the addresses that
  hold identifiers.
- Case: /mock-draft/{code} is the invite link. Anyone signed in who reads it in a report
  can open the lobby, take a team, or watch. Access needs an account and the reports are
  the owner's own, so this is low.
- Fix: in diagnostics.ts mask the code the same way as the card token:
  replace(/\/mock-draft\/[0-9a-z]{10}(?![0-9a-z])/g, "/mock-draft/[code]"), and also
  from=[0-9a-z]{10} in free text if the query strip does not already remove it. In the
  privacy paragraph, while mock drafts are on, add to the list: "and the code of a mock
  draft room in its address". Turning measurement off for room pages is the other choice,
  but it would leave no count of how much the rooms are used.

## Checks

- Live database, read only. 12 mock_draft tables: RLS on, one service role policy each, no
  grant to anon or authenticated, none in a realtime publication. 45 functions: search_path
  set on all, nothing for public or anon. mock_draft_topic_open is the only one
  authenticated may run. Internal helpers have no service_role grant.
- All 45 live function bodies match the last version of each in the migration files (md5).
  That covers 0468 to 0479, plus the trigger functions from 0457, 0461 and 0467.
- realtime.messages: RLS on, one policy, select for authenticated through
  mock_draft_topic_open. No insert policy, so a browser cannot send.
- The role tables that the permissions rest on are service role only, and so are their
  functions.
- npx vitest run app/api/mock-draft app/api/cron lib/mock-draft/server app/draft-card plus
  the guard and naming tests: 45 files, 1,072 passed, 8 skipped, 0 failed.
- npx vitest run app/api/og/draft-card app/mock-draft app/admin/mock-draft lib/analytics
  lib/client-errors lib/permissions: 24 files, 189 passed.
- routes.test.ts and snapshot-privacy.test.ts both list every route file, including mine,
  share, share/off, the chat routes and the boards answer with dates. Run it again is a
  page read, not a route, and has its own test in lib/mock-draft/server/run-again.test.ts.

## Not verified

- No route, page or picture was called over HTTP, and no production build was searched for
  secrets. Client files import only types from lib/mock-draft/server, found by search.
- The HTTP status and headers of a switched off card on the live site.
- Neither cron job was run.
- What Google Analytics really sends (L3).
