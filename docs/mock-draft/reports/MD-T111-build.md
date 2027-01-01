# MD-T111 build: the public draft card

Spec: design-spec-2.md part A. Plan 21.4 item 2.

## What was done

- Results version 2. Awards and steals are worked out when a draft finishes and are
  stored with the grades. Version 1 rows still read, with both marked unknown.
- Table mock_draft_shares (migration 0475).
- lib/mock-draft/server/share-card.ts: switch on, switch off, read your own, and the
  public read. Routes POST /api/mock-draft/[code]/share and /share/off.
- Public page /draft-card/[token].
- Two pictures: 1200 by 630 and 1080 by 1920. The member's own picture in the results
  page now draws the same card.
- "Share your draft" with the switch, at the end of the results page.
- From the lead's notes: grade-list.tsx prints its score with shownScore, with a test.
  The card prints no score. Its letter comes from readStoredResults, which runs
  withCurrentLetter. A test stores an old letter and checks that the card does not
  show it.

## Applied to the database

One migration, `mock_draft_shares`, saved as 0475_mock_draft_shares.sql. It adds one
table, one index, one trigger and one policy. Nothing was removed or changed.
lib/database.types.ts was regenerated; the only difference is the new table.

Checked in one begin and rollback call:
- The only policy is mock_draft_shares_service_role_all. RLS is on.
- anon and authenticated: select, insert, update and delete all refused (42501).
- service role: a short token, an uppercase token, an empty name, a 31 character name,
  a leading space and a hidden character are all refused by the checks.

## Files

Created:
- supabase/migrations/0475_mock_draft_shares.sql
- lib/mock-draft/draft-card.ts, draft-card.test.ts, draft-card-fixtures.ts
- lib/mock-draft/server/share-card.ts, share-card.test.ts, draw-card.tsx
- app/api/mock-draft/[code]/share/route.ts and share/off/route.ts
- app/api/og/draft-card/[token]/respond.ts, route.tsx, route.test.tsx, story/route.tsx
- app/draft-card/[token]/page.tsx, page.test.tsx
- components/mock-draft/share/draft-card-image.tsx, draft-card-page.tsx,
  share-card-control.tsx, share-card-control.test.tsx

Moved: app/mock-draft/[code]/results/load-players.ts to lib/mock-draft/server/.

Changed:
- lib/mock-draft/draft-results.ts, server/finish-room.ts, server/read-results.ts and
  the tests of the first two
- lib/mock-draft/page-links.test.ts: the list of files that link to /tools/mock-draft
  has the new page
- app/api/mock-draft/schemas.ts, routes.test.ts, snapshot-privacy.test.ts
- app/mock-draft/[code]/results/page.tsx, image/route.tsx and their tests
- components/mock-draft/results/results-view.tsx, grade-list.tsx, results-fixtures.ts,
  results-share.test.tsx, results-view.test.tsx, grade-list.test.tsx
- lib/breadcrumbs.ts: the trail says "Draft card", then the card's name, and never
  prints the token
- next.config.ts: the member picture route gets the picture fonts in production. It sits
  outside /api/og, so they were not included for it before
- lib/database.types.ts

## Where this differs from the spec

- API routes in place of server actions, as the task asked.
- computeDraftResults keeps the input `gradeSettings` and has a new optional
  `awardSettings`. The grading guard test passes the old name and must not be edited.
- Player card: the pick and value sit under the photo, not beside it. At the smallest
  allowed sizes they do not fit beside a 112 px photo.
- Wide picture: the grade starts at 76 px, not 84, so it does not touch the panel edge.
  A very wide name can go down to 32 px on the wide picture and 36 px on the tall one,
  so that it stays on two lines.
- Tall picture: height left by a missing section goes to the rows first, then the gaps.
- The name on the switch's first use is the team's name, cut to 30 characters.
- Two messages were added. No answer from the server: the card might be on, so the page
  does not say it was not saved. A setting that did not load is never shown as off.
- An account over its limit sees the server's own sentence about waiting.

## New copy

Results page:
- Share your draft
- Copy a picture of your draft. This works with public sharing off.
- Copy image / Copy tall image / Copy link / Open your card / Save name / Saving
- Public draft card
- Makes a page anyone can open with the link, with no account. It shows the name below,
  your grade, awards, steals and players. It does not show this room or anyone else in it.
- Turning this off ends the link. Pictures people already saved or posted stay where
  they are.
- Name on the card
- People with the link see this name.
- Public card is on. Anyone with the link can open it.
- Public card is off. The old link no longer works.
- Name saved.
- That name cannot be used. Pick another.
- That did not save. Try again.
- We could not confirm that change. Reload this page to see the current setting.
- Your public card setting did not load. Reload this page to change it.
- {Team}'s mock draft grade and starters.
- Button names: Copy image: your draft card, as a picture on the clipboard. Copy tall
  image: your draft card in phone shape, as a picture on the clipboard. Copy link: the
  web address of your public draft card. Copy image: your public draft card, with the
  name saved here. Copy tall image: your public draft card in phone shape, with the name
  saved here.

Server answers:
- The draft is not finished yet.
- You do not have a team in this room.

Public page:
- Titles: {Name}: {grade}, mock draft. Or {Name}'s mock draft.
- Mock draft
- Dynasty startup, 12 teams, 20 rounds, {format}. Finished {date}.
- Draft grade / Place / Projected points a week / No grade / No projections
- The card / Share this card
- Copy the picture, or the link to this page.
- Copy image: this draft card, as a picture on the clipboard
- Copy page link: a web address for this draft card
- Awards / This team did not win an award in this draft. / Awards were not worked out for
  this draft.
- Steals / Picks where the player was worth at least 350 more than that pick usually
  costs. / 540 over the usual price / No pick beat its usual price by that much. / There
  was no draft position data for this draft.
- Starting lineup / Bench / Rookie picks / Starting lineup of {name} / Bench of {name}
- Spot, Player, Position, NFL team, Pick, Value / Empty / None / No market value
- Values are from {source} on the day of the draft.
- Run your own mock draft / Free with an account. The computer drafts for any team nobody
  takes. / Start a mock draft
- Breadcrumb: Draft card

Pictures:
- Mock Draft Room / Dynasty startup mock draft / 12 teams, 20 rounds, {format}
- Draft grade / 2nd of 12 / No grade
- Pick 1.04 / 7,412 value / No market value / Steal, 612 over the usual price
- Awards / Best steals / Starting lineup / and 1 more / and 2 more starters / Empty
- Every spot is empty
- Pick 6.09, 540 over / Pick 6.09, 540 over the usual price
- No pick beat its usual price by 350 or more / No draft position data for this draft
- Values from {source} / ffbeacon.com/tools/mock-draft / Run your own at
  ffbeacon.com/tools/mock-draft
- Spoken: {Name}, dynasty startup mock draft. Draft grade B plus, 2nd of 12. Awards: ...
  Best steal: {player} at pick 6.09. Top starters: ... Or: No grade for this draft.

## Checks

- tsc for the project: no errors.
- eslint on every file above but the generated types and the SQL: no errors, no warnings.
- vitest on the mock draft suites, the picture routes and the guard, naming and migration
  tests: 160 files, 3071 passed, 8 skipped.
- Eight real pictures were drawn with real player photos and six of the first set looked
  at: a full card, a 30 character name, no grade, no awards, no steals, twelve starters,
  a missing photo and a black team mark. That found two faults, a name running over the
  next line and a broken word. Both were fixed and the pictures drawn and looked at again.

## Not verified

- Nothing was opened in a browser: no local server was running. Still to check: the
  public page in both editions and at 360 px, the switch by keyboard and screen reader,
  and copying each picture.
- A real card from switch to public page. No finished room exists in the database, so the
  full insert and the deletes that follow an account, a room or a team are untested there.
  The switch, the token and the public read are tested against an in-memory database.
- The fonts of the member picture in a production build (next.config.ts).

## To know

- When the mock draft settings cannot be read, the site treats the feature as off, so a
  public card is a 404 for that moment and not a 503. Every other failed read is a 503,
  or the error page.
- The privacy policy was not touched. It may need a line saying that a drafter can make a
  card public.

## Waiting for the owner

Nothing.
