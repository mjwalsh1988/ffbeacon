# Browser check R5, 2026-12-30

Production build on localhost:3210, signed in. Desktop viewport 1384 wide.
Phone: the window stops at 500 (client width 485). A 390 popup (client width
375) was used for overflow, h1 and two of the highlight checks. No source file
or database row was edited. Searches use rate limit slots and league pages
compute on view, as in normal use.

## 1. Suggestion highlight: FAIL (Free Agent Finder list only)

The highlight itself passes on all seven, night and day. Active row: night fill
rgb(237,238,233) with text rgb(18,16,25); day fill rgb(17,19,18) with light
text. Team, position and number text takes the row text color (16.17 to 1 in
night). Filled position tags keep white on violet. Outlined, dashed and double
tags stay visible.

- Who Should I Start: PASS. One filled row; hovering moves the highlight. The
  input has a 3px ring (lamp at night, violet by day). The already picked
  player (Jeffrey Bassa) is highlighted and still reads "PICKED"
  (aria-disabled true). When not highlighted that row is very dim.
- Trade Calculator (?league=none): PASS. Needs 4 characters. One filled row.
  With a league selected the page shows a roster list with Add buttons instead.
- FAAB: PASS. One filled row, rank figure readable.
- Header search: PASS. One filled row.
- League switcher (on a league page): PASS with a note. Arrow keys do not move
  through it (links, reached by Tab). The focused link is filled and has an
  inset 3px ring. A hovered link is filled too, so two rows can be filled and
  the ring tells them apart.
- Glossary: PASS with the same note. Results are buttons reached by Tab; arrow
  keys do nothing. Focus: fill plus inset ring. Hover: fill only.
- Free Agent Finder: FAIL at 1384 and 500, both editions. The highlighted row
  is correct, but the suggestion list has no background
  (getComputedStyle transparent on the ul). Page text ("How to read a result",
  "Free agent", "Rostered") shows through the other rows and both are
  unreadable. components/free-agent-finder-panel.tsx line 561:
  "absolute ... border-t border-line" with no bg class. That line is not in the
  working tree diff, so this predates the change.

## 2. FAAB manual mode: PASS (league bid NOT CHECKED)

12-team, start 9. No result says "No weekly projections for this player right
now" and no projection is shown as 0.

- Justin Jefferson: BID 18 FAAB, 62% chance to win. "Worth up to 86 FAAB to
  you. Above that, let him go." "To make sure of him: 41 FAAB, 90% chance to
  win." "Adds about 7.3 points a week over 1 week." "Most fantasy playoffs have
  started, so this bid counts week 17 only."
- Brandon Aubrey (K): BID 6, 63%. Worth up to 8. To make sure: 10, 75%. "Adds
  about 0.9 points a week over 1 week."
- Denver Broncos (DEF): BID 6, 63%. Worth up to 14. To make sure: 18, 87%.
  "Adds about 1.4 points a week over 1 week."
- Myles Garrett (DL): BID 0, 60%. "Worth up to 0 FAAB to you." "He does not
  beat what you can already start across your 1 remaining week. That makes him
  insurance, which is a fine reason to add someone and a bad reason to spend.
  Bid what a bench spot is worth." "Adds 0.0 points a week over your current
  lineup." (a gain, not a projection). "From week 14 leftover FAAB buys
  nothing." "Most fantasy playoffs have started, so this bid counts week 17
  only." "Defender points here are Sleeper's default IDP scoring..."
- Copy oddity on the Garrett chart summary: "Bidding 0 wins about 60% of the
  time; 0 wins about 60%."
- League bid: NOT CHECKED. It needs "Use this league", which writes the
  member's current league (rememberCurrentLeague, league-panel.tsx line 392).

## 3. Who Should I Start, unavailable player: PASS

Puka Nacua (IR) against Justin Jefferson, week 17. This week, Win now and
Dynasty each show under Opportunity: "Context only, not counted toward the
verdict" and "Puka Nacua: On injured reserve"; Jefferson "Starter, Depth chart
slot 1". With Ja'Marr Chase added, Nacua's Opportunity cell reads "On injured
reserve" and "Context only, not counted toward the verdict".

## 4. /privacy: PASS

"Effective December 30, 2026". "We store questions you send through the guide
and contact forms, along with any name or email address you choose to include
with them." "Messages you send through a contact form: deleted 12 months after
we mark them handled. Questions you send through the guide: deleted 12 months
after we publish an answer or decide not to. A published answer stays in the
guide. A message or question we have not dealt with is kept while it waits. If
we did not record which form sent one, we keep it until we delete it. When an
account is deleted we delete the ones sent while signed in to it, and the ones
sent with its confirmed email address."

## 5. After Ask BEAM removal: PASS, one part NOT CHECKED

- /guides/how-ff-beacon-works loads; no error.
- Signal Guide panel opens and lists entries at both widths; no error. Its
  content is stale: "One is live: our fantasy football terms glossary, which
  defines 107 terms" and "Two more are being written", while the site lists 13
  guides and the glossary says 113 terms.
- Header search returns players and articles.
- /games/long-shot loads, one h1. The search box only exists after a round
  starts, so typing in it was NOT CHECKED. Its endpoint
  /api/games/long-shot/search?q=jeff returns 200 with 8 results.
- /tools/ask-beam lands on /tools.

## 6. League pages (Price Check Army, Alpha Squad): PASS

Overview, Lineups, Matchups, Decisions, Transactions load at 1384 and 375 with
no error text, one h1, no overflow. Console errors: none at desktop. The
transactions feed shows 32 trades with dates back to Aug 8, 2026, so older than
a week. No line about a commissioner setting a score on these five pages.

## 7. Picture routes: PASS

- /api/og/page/home: 200 image/png, 1200x630. With ?zzz=1 it redirects to the
  clean address.
- /api/og/player/justin-jefferson-6794: 200 image/png, 1200x630. With ?zzz=1 it
  redirects to the clean address.

## 8. h1, overflow, console: FAIL (one page)

- One h1 on every page measured. No console errors on the desktop and 500 wide
  pages where read. The 375 popup's console cannot be read.
- FAIL: /guides/how-ff-beacon-works at 375 client width overflows by 10px
  (scrollWidth 385). The cause is an unwrapped inline code element reading
  "currentProjectionSourceCached()". An internal function name is also showing
  in public guide copy. No overflow at 485.
- All other pages: 0 overflow at 375 (privacy, Who Should I Start, Trade
  Calculator, FAAB, Free Agent Finder, glossary, long-shot, tools, a player
  page, the five league pages).
