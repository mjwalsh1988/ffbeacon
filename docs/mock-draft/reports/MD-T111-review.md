# MD-T111, T112 and T120 review: public card, legal copy, types and account deletion

Findings only. No high findings. Four medium, seven low.

## Medium

M1. The card's token is sent to Google Analytics and Vercel, and stored in client error reports.
- Where: components/google-analytics.tsx:61, components/google-analytics-library.tsx:27 and lib/analytics.ts:52 (only /admin is excluded); app/layout.tsx:312 (SpeedInsights has no beforeSend); lib/client-errors/diagnostics.ts:339 (the path is stored for 90 days and can be emailed to the owner).
- Failure: a drafter presses "Open your card" on the live site. Google records the page address /draft-card/{token} and the title, which holds the typed name and grade. Anyone with access to those reports can open the card while it is on. If the page throws in the browser, the same path goes into the error table. The privacy page (Analytics) lists the identifiers in page addresses and does not name this one.
- Fix, three parts:
  1. In lib/analytics.ts add isUnmeasuredPath(pathname): isAdminPath, or the path starts with /draft-card/. Use it in trackEvent and GoogleAnalyticsLibrary, and change the inline test to /^\/(admin|draft-card)(\/|$)/. In a browser, check that the next page after a card does not send the card's address as page_referrer.
  2. Wrap SpeedInsights in a small client component whose beforeSend returns null when the event's address is under /draft-card/.
  3. In buildClientReport, replace /draft-card/{anything} with /draft-card/[token], in the path and in the message and stack text.
  Add a test for each.

M2. The card copy leaves out things the card shows.
- Where: app/terms/page.tsx section 5; app/privacy/page.tsx "Mock drafts", third paragraph; components/mock-draft/share/share-card-control.tsx:146.
- The page also shows projected points a week, the number of teams and rounds, the format, the finish date and rookie picks. The terms say "the team name you chose", but the card shows the name typed for the card, which can differ from the team name in the room.
- Fix, terms: "A public draft card for your mock draft team is off until you turn it on. Then anyone with the link can see the name you typed for the card, your grade, place, projected points, awards, steals and your team's picks, with the draft's size, format and finish date. It never shows the room or the other people in it. Turning it off removes the public address."
- Fix, privacy: "A public draft card is made only if you turn it on. We store the name you type for it with your account and team. Anyone who has the link can see that name, your grade, place, projected points, awards, steals and your team's picks, with the draft's size, format and finish date. They do not need an account. The card never shows the room or the other people in it. Turning it off removes the public address. Pictures people already saved or posted stay where they are."
- Fix, switch: "Makes a page anyone can open with the link, with no account. It shows the name below, your grade, projected points, awards, steals and players, and the draft's size, format and date. It does not show this room's name or anyone else in it."
- These are not the three owner-approved sentences. Those are present word for word.

M3. The privacy page's retention and access sentences are not fully true.
- Where: app/privacy/page.tsx "Mock drafts", first and second paragraphs, and the first mock draft item in section 6.
- a. Storage leaves out chat mutes (mock_draft_mutes), queues and copied rankings (mock_draft_member_views).
  Rewrite: "For mock drafts we store each room and its settings, who has each team and its team name, every pick and whether a person or the computer made it, and the grades. We store chat messages, reports of them and who was muted. We also keep a record of changes to the room, when you were last in it, and your queue, your copied rankings and your other choices there."
- b. "Anyone signed in who has the link can watch, unless the room is set to people with a team only" is false in the lobby, which any signed-in person with the link can open, and for the room owner and staff (lib/mock-draft/server/access.ts:65). It also does not say that staff read reported messages.
  Rewrite those sentences: "Anyone signed in who has the link can open a room before its draft starts. After that they can watch, unless the room is set to people with a team only. The room owner and our staff can always open it. Anyone who can open a room can read its chat. A message removed from the chat is kept until the chat is deleted, so that our staff can check a report."
- c. Chat sent after the finish stays until that line itself is 30 days old (cleanup.ts:203 to 229). A room with a pick also keeps its results, its record of changes and each member's visit row with no end date, which the item does not say. The cleanup runs once a day, so the hours are a minimum.
  Rewrite the item: "Mock drafts: a room that made at least one pick is kept with no end date. That includes its settings, teams, picks, grades, record of changes, and your choices and last visit. A daily cleanup removes a room that never made a pick once it has gone unused for {unusedRoomHours} hours. It closes a paused room that nobody returns to for {pausedRoomHours} hours, and the picks stay. Chat messages, and reports about them, are deleted about {chatDays} days after the draft finishes or its room closes. A message sent after that point is deleted when it is about {chatDays} days old. A public draft card stays until you turn it off or your account is deleted."
- The numbers do come from the saved settings. Defaults are 24, 72 and 30. The live row has no pausedRoomHours, so I expect the parser to use the default of 72; I did not run that.

M4. The retention sentences are false until the cleanup job runs.
- Where: vercel.json has no mock-draft entry, and lib/cron-runs.ts:483 and 490 have an empty schedule.
- Failure: with the switch on, chat is never deleted and unused rooms are never removed, while the privacy page says they are.
- Fix: schedule both mock draft jobs in the same release as the switch (plan 21.4 item 10). The lead already has this on the launch list; it blocks launch.

## Low

L1. lib/account-deletion/delete-account.ts:771. The room step runs before the check for orders changed during the deletion.
- Failure: that check stops the deletion, so the account stays, but the member has already lost every team and owned room. Also, a member who makes or joins a room between the two steps leaves a room with no owner. A live room set to wait when time runs out then has nobody to act for it, and the cleanup closes only lobby and paused rooms.
- Fix: move the step to directly before step("sign-in account"), after the orders step. That closes most of the gap. For the rest, have the daily cleanup close live rooms with owner_id null and no recent activity. Add a test that an order found in between leaves leaveAllRooms uncalled.

L2. lib/mock-draft/server/share-card.ts:86 and 126. The rate limit slot is claimed before the room code's shape and the name are checked. The project rule is validate, then claim.
- Failure: a refused name or a malformed code uses up one of the member's 60 room actions a minute.
- Fix: check isRoomCode(code) in both functions, and run checkName in turnOnShare, before claimSlot. Update the test that expects the order.

L3. lib/mock-draft/server/share-card.ts:173. isAccountSuspended answers false when the list could not be read, and can be out of date on another server. The file header says a failed read throws.
- Failure: on a new server with the list unread, a suspended member's public card opens.
- Fix: use readAccountSuspended(share.member_id), which reads now and throws. That gives the 503 or error page the header promises. Update the mock and add a failed read case.

L4. components/copy-image-button.tsx:138 with the public pictures. Prewarm loads the picture on hover or focus, and the press fetches it again. The public pictures are no-store, so each is drawn twice, and tabbing past a button draws one. Each draw counts toward the limit of 60 a minute shared with every league picture.
- Fix: add a prop prewarm (default true). Pass false for the two public buttons in share-card-control.tsx and, through ShareStrip, on the public page. Keep no-store.

L5. app/draft-card/[token]/page.tsx. The page has no rate limit, while its pictures do. A valid address costs about nine database reads for every view, with no cache.
- Failure: one posted link opened in a loop by a script runs those reads each time.
- Fix: accept it for launch under Vercel's bot protection and record that choice, or claim a per-visitor slot in the page after the token's shape check. Do not add a cache: a switched-off card must close at once.

L6. app/draft-card/[token]/page.test.tsx and share-card.test.ts. No test joins the real pieces: switch on, open the page and both pictures, switch off, then get a 404 from all three. Each side is mocked at readPublicCard.
- Fix: one test with the in-memory database and the real share-card module that does this for the page, the wide picture and the tall one. Repeat it by hand on a real finished room, and confirm the HTTP status of the page is 404 and its Cache-Control is no-store.

L7. app/privacy/page.tsx, the item on deleted accounts. "Your chat messages lose your name" can be read as the text going too.
- Rewrite: "Your name is removed from your chat messages, and their text stays until the chat is deleted."

## Checks

- npx tsc --noEmit -p .: clean.
- npx eslint --max-warnings 0 on lib/mock-draft, app/api/mock-draft, app/api/og/draft-card, app/draft-card, app/mock-draft, components/mock-draft, lib/account-deletion, lib/legal, app/terms, app/privacy, app/my-beacon/profile, lib/breadcrumbs.ts and next.config.ts: clean.
- npx vitest run on the folders in the brief, plus app/api/og/draft-card, lib/legal, app/my-beacon/profile and the guard, naming and migration tests: 129 files, 2,355 passed, 8 skipped, 0 failed.
- Live database, read only: mock_draft_shares has RLS on, one policy (mock_draft_shares_service_role_all, service_role), no grant to anon or authenticated, both cascades, and is in no realtime publication. It has 0 rows.

## Not verified

- Nothing was opened in a browser or heard with a screen reader. The switch, focus and announcements were checked by reading the code and through its tests.
- The real HTTP headers and status of the page, and the fonts of the member picture, in a production build.
- The cascades on a real row. The constraints are in place, but no finished room exists.
