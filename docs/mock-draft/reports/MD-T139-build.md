# MD-T139: Mock This League

Built from docs/mock-draft/design-spec-5.md.

## What it does

- Dynasty leagues have a "Mock This League" button in the header of every league page, with the line "Practice a startup draft with this league's settings." The Draft page has it through the same header.
- It opens /mock-draft/new?league={id}. The address holds the id only. The server works out every setting again from the stored league row. No Sleeper call is made and nothing is cached.
- The form lists what was filled in, says what is different from the league, and asks only the clock, extras and invite questions. "Change these settings" opens format, teams, rounds and lineup in place.
- Only settings are filled in. Teams stay empty. The room name starts as "{league} mock draft".
- Guests go through the usual sign in and come back to the filled in form.

## Files

New:
- docs/mock-draft/design-spec-5.md
- lib/mock-draft/league-setup.ts and its test
- lib/mock-draft/server/league-setup.ts and its test
- components/mock-draft/setup/league-settings-panel.tsx
- components/mock-draft/setup/league-problem-notice.tsx
- components/mock-draft/setup/setup-form-league.test.tsx
- components/league-shell/mock-league-entry.tsx and its test
- components/league-shell/read-mock-league.ts

Changed:
- app/mock-draft/new/page.tsx, page.test.tsx, new-room-form.tsx
- components/mock-draft/setup/setup-form.tsx, setup-form.test.tsx, step-rail.tsx
- components/league-shell/league-shell.tsx, league-masthead.tsx
- lib/mock-draft/settings.ts (fitRoomName pulled out of defaultRoomName)
- lib/sleeper-to-format.ts (one parameter type widened)

## Mapping rules and fallbacks

Every fallback below is stated in the form, except the two marked silent.

- Format: the league's own resolved format. When mock drafts do not offer it, the closest one they do. Unknown scoring asks for a check.
- Tight end bonus: named when the league's bonus is not the one the values are built for.
- Teams: 10, 12, 14 or 16, nearest, ties go up. Missing gives the default of 12.
- Rounds: starters plus bench, kept between 10 and 30. Injured reserve and taxi spots are not counted (silent).
- Lineup: two position flex spots become FLEX. Spots over the limit are cut and their rounds stay. Defensive players and unknown spots are left out with their rounds. A lineup that computer teams cannot fill, or one that cannot be read, becomes the usual lineup.
- Room name: cut to fit. A league name with a blocked word gives the usual room name (silent).
- Failed read, or the rate limit: "We could not load that league just now" with a Try again link. League not found and not dynasty have their own sentences. All three show the normal form.

## Checks

- Vitest on league-shell, app/leagues, app/mock-draft, the setup form, league-setup, lib/mock-draft/server, settings, masthead, sleeper-to-format and every guard and naming test: 91 files, 1431 tests, all pass.
- Typecheck and lint: pass. Full suite and build: not run, as instructed.
- Browser, signed in: Alpha Squad gave 12 teams, 30 rounds, Dynasty PPR SF TEP, 1 QB, 2 RB, 3 WR, 2 TE, 2 FLEX, 1 SUPERFLEX. A 32 team league with defensive players gave 16 teams and four difference sentences. A redraft league has no button, and its id in the address gives the not dynasty sentence. An unknown id gives the not found sentence.
- Keyboard: the button, the disclosure (focus moves to its heading) and Create the room all worked with Enter.
- Widths: 390, 800 and 1366 were measured in a popup, for the header and for the form with the panel open. No sideways overflow, nothing cut off, and no form button, link or select under 44 px high. Screenshots were at 1904 only.
- Day edition was looked at by setting data-edition on the page, for the header and the panel.
- Browser console: no errors.

Test room: "TEST league mock", share code qktermxkso. Not started, not deleted. It shows 12 teams, 30 rounds and Dynasty PPR SF TEP.

## Found and fixed while checking

- "1 extra points per catch" now reads "1 extra point per catch".

## Not verified

- The lineup inside the created room: the lobby does not show it. Tests cover that the form sends it.
- The guest sign in round trip in a browser. Tests cover the redirect and return address.
- Real pictures at phone and tablet widths, and a screen reader.
- The dev server logged "Cannot read properties of undefined (reading 'run')" three times while the league page compiled for the first time. The page returned 200, and it did not come back on later loads. The cause was not traced.

## Worth knowing

- Leagues with a 0.75 tight end bonus, such as Alpha Squad, show the tight end sentence every time.
- design-spec-5 replaces plan 21.4 items 5 and 31 idea 1.
- Pages that draw a sign in notice in place of the league header have no button.
