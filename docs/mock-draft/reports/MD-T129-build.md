# MD-T129 build: room creation loading page (plan 21.4 item 33)

## Measured, 12 teams, 20 rounds, dev server

Server work inside createRoom (timed with temporary lines, since removed):

| Step | ms |
| --- | --- |
| action rate slot (after settings and session) | 137 (warm 92) |
| check the input | 197 (warm 167) |
| burst and daily create slots | 189 (warm 141) |
| count open rooms | 88 |
| insert the room | 68 |
| insert 12 seats | 86 |
| total | about 765 |

No player pool is built at creation (it is built at start).

From the press, seen by the browser:

| Stage | First run | Warm |
| --- | --- | --- |
| POST /api/mock-draft | 4,908 | about 1,100 (919 for a refusal at the open rooms check, plus the two inserts) |
| room page request (page data part 180 to 220, first run) | 2,383 | 935 |
| first room read | 8,623 | 1,016 |
| lobby usable | 16,389 | about 3,200 to 3,500 (estimate: warm stages added) |

Development mode costs: nearly all of the first run column is on-demand compiling.
Warm numbers still carry unminified React and uncompiled-cache overhead.
Production was not measured. A true warm full create was not measured: the
account hit the 3 open rooms cap, so the warm POST is the refusal time plus the
first run's insert times, and the warm page and read are from opening the made
room from /new.

## Design chosen: (a), stages the browser really sees

Creation stays one server call, untouched. Steps: "Creating your room and its
teams", "Saving your list order" (only with a non-default order), "Opening your
room", "Loading the lobby". No separate "computer teams" or "player list" step:
the first cannot be seen apart from creation, the second does not happen here.
The live channel join is not a step, because the lobby is usable without it and
has its own connection line.

- A new layout (app/mock-draft/layout.tsx) draws the page, so it survives the
  move to the room. The page underneath stays mounted and hidden.
- Appears after 600 ms. The button says "Creating" at once.
- Segmented bar: finished steps filled, the current one pulses (off with reduced
  motion). Time alone never moves it.
- Failure: refused gives Try again (submits the same form) and Back to your
  choices; no answer gives Check your rooms and no Try again; made but not open
  after 30 s gives Open your room. Field errors and the open rooms cap go back to
  the form, which already links to the fix.

## Files

- components/mock-draft/setup/room-creation.ts (new)
- components/mock-draft/setup/room-creating.tsx (new)
- components/mock-draft/setup/room-creating-host.tsx (new)
- components/mock-draft/setup/room-creating.test.tsx (new)
- app/mock-draft/layout.tsx (new)
- app/mock-draft/new/new-room-form.tsx
- app/mock-draft/new/page.test.tsx
- create-room.ts and [code]/page.tsx: timing lines added, then removed

app/globals.css not touched. No database change by migration or SQL.

## Test room

One: so9tfr1p9w (left open). It brings the signed-in account to 3 open rooms, the
cap, so the next create there is refused until one is closed.

## Checks

- eslint on my files: clean.
- vitest components/mock-draft/setup and app/mock-draft: 117 passed.
- Wider run: 89 failures in 4 files, none mine: draft-view and room-client
  (PlayerLines renders an undefined import), injury-flag, and
  lib/projections/raw-column-guard (lib/mock-draft/pool-loader.ts and its test).
- tsc: clean for my files. It needs more memory than the default here (ran with
  max-old-space-size 8192). Errors seen were in other agents' files.

## Browser check done (desktop, night)

With the POST answer faked in the page: loading page, focus on its heading, real
move to the existing room, focus on the lobby h1; failure, Try again, Back to
your choices with focus on the form's error.

## Still to look at

Phone width, day edition, a screen reader pass (are the step lines heard after
the focused heading), and the time on the deployed site.
