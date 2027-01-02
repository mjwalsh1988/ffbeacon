# MD-T139 review: Mock This League

No high findings. Three medium and ten low. Must fix: M1, M2, M3, L1, L2.

## Medium

### M1. The header gets much taller on laptops. MUST FIX
components/league-shell/league-masthead.tsx:163 to 187. The three column layout starts at
lg (1024), but the league sidebar also starts there, so Roster and Scoring are squeezed and
their tags wrap. Spec 1.2 says the header is no taller. Measured on Alpha Squad, height of
the facts row with and without the button:

- window 1024: 318 px with, 168 px without (150 px taller)
- window 1104: 268 px with, 168 px without (100 px taller)
- window 1274: 168 px with, 118 px without (50 px taller)
- window 1904: 118 px both ways

Failure: on a 1024 to 1280 laptop, or a wider one at 150 percent zoom, the button pushes the
league sections down more than it would on its own row (about 72 px).
Fix: keep the tablet row (button with the line beside it) until the content is wide enough
for three columns, 2xl or a measured min width, in both the masthead and mock-league-entry.tsx:12.

### M2. Every dynasty league page reads the feature switch uncached. MUST FIX
components/league-shell/read-mock-league.ts:12. isMockDraftEnabled goes to the database on
every render, and LeagueShell waits for it. The project has the cached read for exactly this,
isMockDraftListed in lib/mock-draft/listed.ts ("Pages that decide access use
isMockDraftEnabled", the menu and lists use the cached one). The site header already calls
isMockDraftListed in the same request, so using it costs nothing more.
Failure: an extra service role query on each dynasty league page view, scrapers included, and
the page shell waits on it when that read is slow.
Fix: use isMockDraftListed. It already answers false on a failure, and the setup page still
decides access itself.

### M3. A tight end bonus is announced as a setting that is different. MUST FIX
lib/mock-draft/league-setup.ts:91 to 96 and 257 to 264; league-settings-panel.tsx:77.
For a 0.75 league the panel says Format "Superflex, TE premium, PPR", which matches the league,
yet the screen reader hears "One setting is different from your league" every time (seen on
Alpha Squad). No setting differs and nothing under "Change these settings" can settle it.
Fix: see point (a) below.

## Low

### L1. An unreadable lineup also makes superflex a guess, and that is not said. MUST FIX
league-setup.ts:237 to 265 and 288. Superflex is worked out from roster_positions. When those
are missing, the league is treated as one quarterback, isExactFormatMatch is true, and the only
sentence asks for a check of the lineup and the rounds.
Failure: a superflex league with no stored positions opens as 1QB, the setting that moves
values most, with nothing said about the format.
Fix: when roster_positions is not a usable list, say "check the format, the lineup and the
rounds", or add a formatSlug note.

### L2. The usual lineup fallback throws away what was said about left out rounds. MUST FIX
league-setup.ts:290 to 295. All lineup notes are dropped, including "Your league starts 3
defensive players ... their rounds are left out". Rounds are still cut for them.
Failure: 6 WR, 3 DL and 4 bench. Rounds become 10 from 13 and nothing says so. With fewer spots
the rounds note can also read "Without those spots your league has 8 roster spots" with no
earlier sentence for "those spots" to point at.
Fix: drop only the notes about spots that were replaced (narrow flex and over the limit). Keep
the defender and unknown spot notes. Add a test with defenders in this path.

### L3. Changing the format quietly replaces the league's lineup. Recommended
setup-form.tsx:374 to 381. Seen in the browser: going from Superflex TE premium to 1QB changed
the lineup from 2 TE to the usual 1 TE, as well as removing the superflex spot. The only sign is
a "Changed" tag above, which a screen reader user on the format tiles does not hear.
Fix: keep the league's spots and remove only the superflex spot (or add one), or say politely
"The starting lineup changed to fit this format."

### L4. "Could not tell" is counted and headed as "different". Recommended
league-setup.ts:93 to 95, league-settings-panel.tsx:77. "We could not tell how many teams your
league has" is announced as "One setting is different from your league", which is not known.
Fix: heading "What to check" and the spoken line "One setting needs a look."

### L5. Taxi and injured reserve are left out silently. Lead to decide
league-setup.ts:7 to 13 and 98. The header comment says nothing is changed silently, and this is.
A league with taxi spots that were filled in its startup gets fewer rounds than it drafted.
Not counting them is a fair choice. Fix: one sentence when the league has them ("Taxi spots are
not counted in the rounds"), or correct the comment.

### L6. The league name in the not dynasty sentence is not cleaned. Recommended
lib/mock-draft/server/league-setup.ts:40. Every other use passes cleanPublicName. A blank name
reads "filled in from . You can", and text direction characters in a name reach the notice.
React escapes it, so this is not an injection. Fix: clean it, with "your league" when empty.

### L7. Reception scoring is named by its bucket. Optional
league-setup.ts:254. A 0.75 points per catch league is told "Your league is Dynasty Half PPR".
Also, a bonus stored as rec_te makes the format TE premium but is never compared with 0.5.
Fix: name the real number when it is not 0, 0.5 or 1.

### L8. One format has two names on one page. Optional
setup-form.tsx:560 to 563 against 1041 and the notes. The panel says "Superflex, TE premium,
PPR". "Your room" and the difference sentences say "Dynasty PPR SF TEP", which is hard to follow
by ear. Fix: use the plain name in the sentences.

### L9. No way back to the league. Optional
app/mock-draft/new/page.tsx. The trail is Mock draft, New. A reader who pressed the button to
look has only the browser's Back. Fix: make the league name in the panel a link, or add a
"Back to {league}" link.

### L10. What falls short of "very elegant". Optional
league-settings-panel.tsx:54 to 99. The panel fits the system: tokens only, square corners,
rules in place of cards, the same lime top edge and figures as "Your room". What is weaker:
- The kicker "From your league" and the long h2 say the same thing twice. A shorter h2 such as
  "Filled in from {league}" would read as a title and take one line. The owner asked that it be
  clear settings were filled in, and this still says so.
- Teams and Rounds are 40 px figures while Format, the setting that matters most, is 18 px body
  text with an empty middle beside it at desktop width.
- On a 390 px phone the panel is 731 px tall and starts at 453 px. "Create the room now" is at
  2232 px. The lineup is there twice, in words and in cells. Less space between blocks would help.

## Two points for the lead

(a) The 0.75 sentence. It is accurate (the boards are built for 0.5) and useful, but it is in the
wrong place, under "What is different from your league" and counted as a difference. Move it to a
plain line under Format, leave it out of the count and the spoken line, and say what it means:
"Tight ends here are valued for 0.5 extra points per catch. Your league gives 0.75, so they are
worth a little more there." For no bonus: "The values here have no tight end bonus. Your league
gives 0.25 extra points per catch."

(b) Leagues over 16 teams. Cutting to 16 is right: it is the largest room the server accepts, and
refusing the league would be worse. "Your league has 32 teams. Mock drafts go up to 16, so this
one has 16." is plain and true. Keep it.

## The dev log line, "reading 'run'": cause found, not this task

It is a development only fault inside Next 15.5.31. I got the stack with a small logging hook:
initializeFakeTask, called from initializeIOInfo, in next/dist/compiled/next-server/
app-page.runtime.dev.js. That is React's development tracing of server work. It happened when a
browser gave up on a request while the page was still compiling. I reproduced it on purpose on a
redraft league, where the new code stops before any read: hang up after 3 seconds of a cold
compile, and the error is logged. Three cold loads that were not interrupted did not log it. It is
in the development runtime only. Nothing to fix here.

## Checked, with nothing to report

- Format comes from resolveLeagueContext on FF Beacon values. Failed, not found and not dynasty are
  kept apart. Nothing new is cached and no Sleeper call is added.
- Dynasty is Sleeper type 2 through deriveKeeperStyle. A redraft league had no button in the
  browser. All league pages that draw LeagueShell pass the league type through leagueMastheadProps.
- Creating a room sends the same request to the same route. The address carries only the id, and
  the server validation in settings.ts is unchanged in behavior. Limits are unchanged; opening the
  form from a league uses one slot of the existing read limit.
- The normal form and Run it again keep their steps, values and words.
- Privacy: leagues has a public select policy (migration 0019) and the league pages show the same
  name, size, scoring and lineup to anyone with the id. No new exposure. The form gets settings and
  the league name only.
- The id must be 1 to 32 digits. The sign in return address is built from a fixed path, so there is
  no open redirect.
- One h1, no skipped heading levels. Opening the region moved focus to its heading, and Done
  changing moved it back to the button. aria-expanded was right. The arrival line was in the live
  region once. Errors stay tied to their fields and open the region.
- Button 48 px tall at every width measured. White on violet is about 7 to 1 in both editions. No
  sideways scroll at 390 px, panel open or closed, and no control under 44 px there.

## Checks run

- Vitest: league-shell, app/leagues, app/mock-draft, setup form, both league-setup tests, guard and
  naming tests: 69 files, 666 tests pass. Settings, run again and sleeper-to-format: 3 files, 76 pass.
- Typecheck and lint: pass with no errors, the other agent's files included.
- Browser, signed in: Alpha Squad header (night and day) and form (night), an unknown id, a redraft
  league page. No room was created and no SQL was run.

Not done: the guest sign in round trip in a browser, a real screen reader, screenshots at phone and
tablet widths (those were measured only), the day edition of the form, a submitted form with a
refused setting.

I stopped the dev servers I started.
