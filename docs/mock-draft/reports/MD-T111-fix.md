# MD-T111 fix report: review findings for MD-T111, T112 and T120

4 medium and 7 low resolved. One part of L1 needed no code. No database writes. Nothing committed.

## By finding

- M1: `isUnmeasuredPath` in lib/analytics.ts covers /admin and /draft-card/. Used by trackEvent and
  GoogleAnalyticsLibrary, and the inline script has the same pattern. Speed Insights is wrapped in
  components/measured-speed-insights.tsx, which drops card events. Client error reports mask the
  token in the path, message and stack (scrubText, so the server route masks too).
  Added: "Open your card" is now a full page load, so the Google script of the results page is not
  running with the card in its history.
- M2, M3, L7: copy below.
- M4: both jobs are in vercel.json and lib/cron-runs.ts, addedOn 2027-01-01.
- L1: the room step is now directly before the sign-in account step. The suggested extra cleanup rule
  for ownerless live rooms is not needed: the database refuses an automatic close of a live room, and
  the worker (scheduled by M4) already pauses a live room nobody is at when computer picking is off,
  or finishes it when it is on. The daily cleanup then closes the paused one.
- L2: room code and name are checked before the rate limit slot, in both share functions.
- L3: the public read uses readAccountSuspended, which reads now and throws.
- L4: new `prewarm` prop on CopyImageButton (`imagePrewarm` on ShareStrip), false for the public
  pictures.
- L5: the public page claims a slot (bucket mock_draft_card_page, 60 a minute for each visitor) after
  the token's shape check. Over it, the page says "Too many requests" and reads nothing. The pictures
  were already limited. No cache was added.
- L6: app/draft-card/[token]/joined.test.tsx: switch on, page and both pictures, switch off, 404 from
  all three.

## Final sentences

/terms section 5
- A public draft card for your mock draft team is off until you turn it on. Then anyone with the link
  can see the name you typed for the card, your grade, place, projected points, awards, steals and
  your team's picks, with the draft's size, format and finish date. It never shows the room or the
  other people in it. Turning it off removes the public address.

/privacy, Mock drafts
- For mock drafts we store each room and its settings, who has each team and its team name, every pick
  and whether a person or the computer made it, and the grades. We store chat messages, reports of
  them and who was muted. We also keep a record of changes to the room, when you were last in it, and
  your queue, your copied rankings and your other choices there.
- People in a room with you can see your display name, your photo, your badge, your bio and the month
  you joined. This includes people who are only watching. Anyone signed in who has the link can open a
  room before its draft starts. After that they can watch, unless the room is set to people with a team
  only. The room owner and our staff can still open it. Anyone who can open a room can read its chat. A
  message removed from the chat is kept until the chat is deleted, so that our staff can check a report.
- A public draft card is made only if you turn it on. We store the name you type for it with your
  account and team. Anyone who has the link can see that name, your grade, place, projected points,
  awards, steals and your team's picks, with the draft's size, format and finish date. They do not need
  an account. The card never shows the room or the other people in it. Turning it off removes the public
  address. Pictures people already saved or posted stay where they are.

/privacy, how long we keep it
- Mock drafts: a room that made at least one pick is kept with no end date. That includes its settings,
  teams, picks, grades, record of changes, and your choices and last visit. A daily cleanup removes a
  room that never made a pick once it has gone unused for {unusedRoomHours} hours. It closes a paused
  room that nobody returns to for {pausedRoomHours} hours, and the picks stay. Chat messages, and
  reports about them, are deleted about {chatDays} days after the draft finishes or its room closes. A
  message sent after the finish is deleted when it is about {chatDays} days old. A public draft card
  stays until you turn it off or your account is deleted.
- Mock drafts when an account is deleted: we take you out of every open room, and a computer can draft
  for your team. A room you own passes to another person in it, or closes. Picks are kept, and your name
  and team name are removed from your old teams. Your name is removed from your chat messages, and their
  text stays until the chat is deleted. Your public draft cards are deleted.

Share switch
- Makes a page anyone can open with the link, with no account. It shows the name below, your grade,
  place, projected points, awards, steals and players, and the draft's size, format and date. It does
  not show this room's name or anyone else in it.

The three membership sentences in lib/legal/membership-facts.ts and both effective dates are unchanged.
Every line stays behind the mock draft switch.

Changes to the reviewer's wording:
- Switch: added "place", which the card shows.
- "can always open it" is now "can still open it": nobody can open a closed room.
- "A message sent after that point" is now "after the finish", which cannot be read as the deletion date.

## Checks

- npx tsc --noEmit -p . : clean.
- npx eslint --max-warnings 0 on the changed code: clean.
- npx vitest run (the folders in the brief, app/api/og, app/api/client-errors, components, the cron,
  analytics, client error, legal, guard, naming and migration tests): 400 files, 4628 passed, 8
  skipped.
- The new code tests failed before the fixes (17 failures and the missing component). The joined test
  covers behavior that was already right.

## Not verified

- Nothing was opened in a browser. Google Analytics loads in production only, so check there that no
  request after leaving a card carries its address as page_referrer. One path is not covered by code:
  leaving a card by a site link and then pressing Back and Forward.
- L6 by hand on a real finished room: page status 404 and Cache-Control no-store after switch off.
- Neither cron job has run on the live site.
