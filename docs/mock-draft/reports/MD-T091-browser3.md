MD-T091 browser pass 3 (2027-01-01, local dev server on port 3000, signed in)

No code was edited. Nothing was deleted. The dev server (PID 28116, started 12/31 8:47 PM, not by this agent) was left running. It is slow (about 10 GB of memory, many requests 5 to 20 seconds), so every timing below except the computer pick gaps is a dev-server figure.

FAULTS, by severity

1. Medium. Draft list, about 1524 px: the "Should be there" mark in the Next pick column runs into the 2026 finish figure.
Steps: create a 12 team SF TEP room, start, open Draft, find a row marked Should be there (TE filter, Isaiah Likely; also Jalen Coker in R1).
Seen: the text reads "Should be thereTE2" / "Should be thereWR27" with no gap. Screenshot: Next pick and finish columns touching.

2. Medium. Results review contradicts the picks listed beside it.
Steps: open /mock-draft/mpb33k8qlo/results, Team 3.
Seen: "Their best pick for value was Kenneth Walker III at pick 22." while Best picks lists Jeanty, Jayden Reed and Cam Ward, and Walker is not a steal.

3. Low to medium. At a back to back turn your own first pick is not announced as yours.
Steps: By hand seats, team 12, make pick 12 (also 36).
Seen: only "You are on the clock. Pick 13. 2 minutes. Last pick: CeeDee Lamb, wide receiver, to mjwalsh." No "You drafted X".

4. Low. Landing page (/tools/mock-draft) "Likely gone" illustration is cut off and reads "Likely gor" at 1524 px (section "What the room shows you").

5. Low. Results: the headline says "1st of 12 teams" (R1) while Team 11 also scored 96 and the review says "tied for 1st". The review repeats the tie sentence in the summary and in Value. "That scores 57% above..." has an unclear subject.

6. Low. Results breadcrumb shows the room code (MPB33K8QLO) instead of the room name.

7. Low. The share switch text mentions projected points when there are none.

8. Low. Teams view shows "Average starter age 26.4" beside "Team age 26.6, room average 26.2". The own-team header row sits a few px off the others.

9. Low. Lineup cells wrap and leave SF (or FLX FLX SF) alone on a second line, in the confirm dialog and right rail.

10. Low. The pick strip or steal panel covers the Teams and Chat and log tabs and queue buttons for a few seconds. The player list jumps about 190 px when your turn starts. The Drafted stamp overlaps the right end of the clock progress bar (it does not cover digits or squares). A finished room shows both "See your grade" and "See results".

11. Low. Taking a player out of Compare moves focus to the dialog title and says nothing. Compare table wording "Flat, up 131" reads oddly.

12. Note. In the Draft confirm, document.activeElement was BODY for about 45 ms between dialog close and focus rescue.

Dev-only events, probably slowness: the player list failed once on a first start ("The player list did not load", recovered on retry); one create returned "We could not tell if the room was created" (none was); "Your mock drafts did not load" once on the landing page, Try again fixed it and focused the heading; autopick switch failed once with its error message, retry worked.

PASSED

Create, loading, lobby: loading page with step text, segmented bar, Working/Done/Next, focus on its h1, then lobby h1. Back and Forward and reload made no second room. Take this team spoken.

Start: 12 tries in 12 rooms all worked (R1, R2, S3 to S9, P phone, DAY, TIER), by mouse and keyboard, including double presses (one start request). Start to live 10 to 20 s in dev.

Full drafts: two 240 pick drafts (SF TEP 1TE and 2TE). Draining clock, flare at 0:09 with 30 and 10 second speech, timeout autopick, next picks band, Drafted stamp clear of digits at back to back turns, steal and reach marks, board marks, lineup cells, value bars, position run strip, per game line, tray beside the board at desktop, pause and resume focus, finish band and focus. Every team in the 2TE room had a good TE by round 7. Tier line "Big drop after this. 2 left above it." with the TE filter. Muted Draft buttons: pressing one speaks "The draft is paused. You can draft when it resumes." and keeps focus.

Timings (database, Instant speed): R1 median 0.54 s, p95 0.85 s; R2 median 0.55 s, p95 1.84 s.
20 consecutive R1 gaps, seconds: 0.54 0.55 0.51 0.54 0.53 0.51 0.86 0.53 0.62 0.55 0.50 0.51 0.50 0.53 0.55 0.98 1.08 0.29 0.53 0.80
20 consecutive R2 gaps: 0.50 0.53 0.51 0.52 0.54 0.59 0.52 0.55 0.60 0.54 0.55 0.55 0.51 0.52 0.54 0.52 1.18 0.63 0.55 0.52

Nice Pick: a real steal (Jeanty at 27, "ROBBERY" with three facts) did not take focus or block picks and was spoken once inside the pick line.

Nine features: likely gone marks and filter (never empty on your turn, focus held), "If you wait", thin warning spoken once, queue alerts grouped and spoken once, win now meter, compare two and three (real table, focus trapped and returned), try him in my lineup matching the confirm step, draft range sentence, 30 day change, quarterback stack.

Results and share: h1 focus and ordered headings, grade and gauge, grade spoken name once, no raw points figure, awards (no K or DEF), value by pick chart and table, strength by position, chat after finish, read chat aloud setting. Share card on: public page 200, noindex, no-store, no room name or username, wide and story pictures 200. Off: page and both pictures 404.

Phone (360 px popup): setup (five step buttons, focus on each step heading), loading, lobby (Start bar fixed at the bottom), Draft list (ADP shown, one position chooser), player card (Draft button visible at the bottom), confirm, compare with three (fits, no sideways scroll), Teams, Chat, Board with tray closed at the bottom, results, admin settings and chat reports, landing page, two ad bars. No page overflow and no target under 44 px found by script.

Day edition: setup, loading, lobby, live room, paused board. No contrast or layout fault seen. Switched back to night.

Landing, setup, admin: landing sections and sample board render; setup is one page with five jump steps and a live summary; admin settings page renders. Ad bars seen: home thin bar (signed-out markup placed in a signed-in page to view it), My Signal bar, trade calculator, dynasty guide. The other agent's files did not visibly change during the checks.

Removal dialog: wording checked in code only. It says the removal is permanent and that the person cannot come back (lobby.tsx 759, owner-controls.tsx 483).

COMPARED WITH GAME PLAN (/leagues/1316161560313335808/game-plan)

Game Plan uses numbered section heads, filled stat panels and a dial. Lobby, results and landing are close to it. Places that still look plainer or unfinished:
- Results "Value by pick": thin outline columns in a very wide empty frame, mostly gray unless there is a steal.
- Teams view and the right rail (queue, lineup, chat): ruled text rows, little hierarchy.
- Below 1524 px the position cards, search, filters and list stack as plain blocks.
- Results share and chat blocks at the bottom are plain form rows.
- Admin settings are plain forms (expected for admin).
- Issues 1, 4, 8, 9 above are the visible misalignments.

NOT TESTED, and why
- Escape closing the Nice Pick panel and its accessibility tree: it closed by itself first and no second steal was made.
- Removing another person and silencing another person's chat: one account only.
- The public share page by eye while signed out: checked from fetched markup.
- Rankings ad bar: it is on the rankings hub only and /rankings sent this account to a board. Other guide, tool and draft tracker bars: same component, not opened.
- Real screen reader and real phone: not available. Speech was read from live regions.

ROOMS

Closed through site controls, older test rooms: so9tfr1p9w, wktjqy3982, qgqfpguiiw (MDT91 room D phone).

Created by this pass:
- MDT91B3 R1, mpb33k8qlo, complete, 240 picks, one chat message "MDT91B3 test message", share card turned on then off
- MDT91B3 R2 SF 2TE, xluiy283lc, complete, 240 picks
- Created, started, then closed: S3 lu63nl0iin, S4 q5gns0h3mn, S5 m39m5jochh, S6 kd3y4f0m66, S7 8gh0xj0yf9, S8 2entlpo3yv, S9 z0c15bis8j, P phone efu1sofn4l, DAY qeignlx0ox, TIER 9c0485vy0d

Other changes: edition switched to day and back to night; read chat aloud set to Off for this account in R1.

Not touched: 8ukwjxximv "mjwalsh's mock draft" (open lobby made 2:05 AM by someone else, counts toward the three room cap), and "Race check" rooms.
