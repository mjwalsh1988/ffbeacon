# MD-T139 fix: Mock This League

Every finding in MD-T139-review.md is fixed, M1 to M3 and L1 to L10. design-spec-5.md has the
new decisions. The 16 team cut and its words are unchanged.

## Findings

- M1, header height. From 768 to 1535 the button is in the last row of the header, with its line over "Last updated" beside it, and the gaps above are a little smaller. The third column starts at 1536, where it adds nothing. I did not use a row of its own, because that would still have added about 72 px on a laptop.
- M2, feature switch. read-mock-league.ts uses isMockDraftListed. League pages make no read of their own for it.
- M3, tight end bonus. The sentence is a plain line under Format in the lead's words. It is not in the list, the count or the spoken line. It works for other bonuses, for a league with less than ours, and for values with no bonus. "A little" is dropped when the gap is over 0.5. It stays when the format changes to one with the same bonus.
- L1, unreadable lineup. A second sentence names the guess: "We could not tell how many quarterbacks your league starts, so this format is for one. Check the format."
- L2, usual lineup. What was left out, and its rounds, is still said. "Without those spots" is now "Without the spots left out", which makes sense alone.
- L3, format change. The league's lineup stays. Only the quarterback spots follow the format, and it is announced and written under the format. Going back announces that the league's lineup is back.
- L4, could not tell. These have their own heading, "What to check", and their own spoken line, "One setting needs a look."
- L5, taxi and injured reserve. "Your league's 1 taxi spot and 2 injured reserve spots are left out of the rounds." Shown only when the league has any. The counts come from the league settings, where Sleeper keeps them.
- L6, league name. Cleaned in the server read, with "your league" when nothing is left.
- L7, catch scoring. A number other than 0, 0.5 or 1 is named, such as "0.75 points per catch". A league over 1 point is now said too. A bonus stored as rec_te is compared as well.
- L8, format names. In league mode the sentences, "Your room" and the list order all use the plain name. The normal form is unchanged.
- L9, way back. "Back to {league}" beside "Change these settings".
- L10, design. No kicker, and the h2 is "Filled in from {league}". Format is the same size as Teams and Rounds. The phone layout is tighter, with smaller lineup cells that fit one row. Nothing is hidden.

## Header height, Alpha Squad, in px

Before is the committed layout. I got it by putting the committed classes back on the page in the
browser and taking the button out. With button is the build that was reviewed.

| Window | Before | With button, as reviewed | Now |
|---|---|---|---|
| 800 | 525 | not measured | 523 |
| 1024 | 550 | 700 | 549 |
| 1104 | 560 | 660 | 558 |
| 1274 | 529 | 579 | 516 |
| 1366 | 540 | 590 | 527 |
| 1535 | 544 | not measured | 530 |
| 1536 | 544 | 544 | 544 |
| 1904 | 544 | 544 | 544 |

These are for one league. Much longer scoring tags, or a longer "Last updated" line, could add a line.
On a phone the button is still its own full width row, as the spec says.

Form at 390 px: the panel is 568 px tall, was 731. "Create the room now" is at 2061 px, was 2232.

## Files

New: lib/mock-draft/format-words.ts and its test.

Changed:
- lib/mock-draft/league-setup.ts, lib/mock-draft/server/league-setup.ts, and their tests
- components/league-shell/league-masthead.tsx, mock-league-entry.tsx and its test, read-mock-league.ts
- components/mock-draft/setup/league-settings-panel.tsx, lineup-spots.tsx, setup-form.tsx, setup-form-league.test.tsx
- app/mock-draft/new/page.tsx and page.test.tsx
- docs/mock-draft/design-spec-5.md

## Checks

- Vitest on league-shell, app/leagues, app/mock-draft, components/mock-draft, the league-setup, format-words, settings, run-again, sleeper-to-format and listed-tools tests, lib/mock-draft/server, and every guard and naming test: 161 files, 2241 tests, all pass.
- Typecheck and lint: pass. Full suite and build: not run, as the rules say.
- Browser, signed in, Alpha Squad. Pictures at 1364 px: the header at night, the form at night and by day. Widths above and 390 were measured in a popup, with no sideways scroll, and no control under 44 px on the form at 390.
- Format change in the browser: superflex to one quarterback kept both tight end spots, took out the superflex spot, and the announcement was in the live region once each way.
- Keyboard: Tab from the last scoring tag reaches the button. Enter opens the settings and focus goes to the heading, arrows change the format, Enter on Done changing puts focus back on the button.
- Console: 0 errors on the league page, and on the form through all four formats.

No room was created and no SQL was run. The dev servers I started are stopped.

## Not verified

- A real screen reader, and pictures at phone and tablet widths.
- The header by day, which uses the same tokens as before.
- L1, L2, L4, L6 and L7 on a real league. Tests cover them.
- The dev log had one "member claim failed" timeout from the league view gate while the page compiled. That code is not part of this task and the page loaded.
