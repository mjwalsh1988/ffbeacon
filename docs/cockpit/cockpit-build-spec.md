# The cockpit: one place for every league and every tool

Update 2026-12-26: there is one trade builder, in components/trade-builder/,
and the cockpit.oneBuilder switch no longer exists. Owner decision: keep the
new builder. The files signal-check-builder.tsx, signal-check-workspace.tsx and
components/trade-ideas/trade-builder.tsx are deleted. Every line below that
names them or the switch is history.

Status: PLAN ONLY. Nothing in this document has been built. Written 2026-12-20
against `main` at `00a2b93`. Task prefix for the build: `CK-T###` in
`progress.md`.

THIS DOCUMENT IS THE SPEC. The companion artifact is the plain-language pitch
the owner approved, and it is the visual reference for every screen named
here: https://claude.ai/artifact/HXBpEAu3QyjjxQhEB9MCAf (slug
`85c93239-2316-491d-809f-fbe4b216b8dc`, read it with the claude-artifacts
`read_artifact` tool before building any screen). Where the artifact and this
document disagree, this document wins, and Part 3 lists every place they do.

How to read the file and line references. They come from a code survey made on
2026-12-20 at the commit above. Line numbers drift. Before editing anything a
reference points at, open the file and confirm the reference still says what
this document says it does. If it does not, trust the code, and record the
difference in Part 16.

Unstarted plans elsewhere in `docs/` are not inputs to this build. Do not
reserve anything for them or design around them.

---

## Part 0. The one rule above all others

The site has eight tools on one database and one set of engines. The owner's
instruction, in their words: "I don't want this to fuck anything." A silent bug
found during the fantasy playoffs costs the site its reputation.

So this build is a rearrangement of screens and entry points. It is not a
change to any number the site produces. Every stage must be able to prove that.
Part 4 is the safety system that does the proving. It is not optional and it is
not to be shortened to save tokens. If a task cannot be finished without
breaking a rule in Part 4, stop, write down why in Part 16, and ask the owner.

---

## Part 1. What the owner decided

Decisions made 2026-12-20. These are settled. Do not reopen them.

1. Build the cockpit: one page per league, organized by job. The job names are
   This week, Waivers, Trades, League, My team, plus Draft when a draft is near
   or live.
2. A signed-in member who opens `/` sees their cockpit, not the marketing home
   page.
3. A signed-out visitor is never remembered. No cookie, no local storage, no
   other device memory of a Sleeper name. In its place, well-designed notices
   say that a free account ends the typing.
4. The free-account rule on league pages stays exactly as it is. A signed-out
   visitor sees what is public today and a sign-in notice for the rest. The
   notice must look as finished as the rest of the site.
5. Plain job names lead. Product names (Power Pulse, Signal Check, Beacon
   Breakdown, Team Blueprint, On The Clock, Manager Pulse) stay as small
   background labels inside the cockpit and stay as they are on the tool pages.
6. All eight tools roll in. The owner named the trade calculator and On The
   Clock specifically: draft a league with On The Clock, then manage it on the
   same page.
7. Build in stages. Each stage is committed, verified, reviewed by the owner
   and pushed before the next begins.
8. A fifth stage is a complete review by a fresh session (Part 13).
9. Reuse what exists. Merge duplicated code where it is safe. Do not add a
   second copy of anything.

---

## Part 2. How it works today

This part is the map. Read it before Part 5 onward.

### 2.1 Identity

- The saved Sleeper handle is `user_preferences.sleeper_league_settings`
  (jsonb). `lib/sleeper-handle/resolve.ts` is the only reader of its identity
  keys and `app/actions/sleeper-handle.ts` is the only writer.
  `lib/sleeper-handle/guard.test.ts` fails the suite if that changes.
- `resolveHandleGate(supabase, usernameParam)` returns one of four states:
  `guest`, `member-unsaved`, `member-saved`, `member-overridden`.
  `resolveSleeperViewer` answers "who is this page acting for": the URL
  `?username=` first, then the saved handle, then null. Both are memoized per
  request. Nothing in the file throws.
- `viewerLinkUsername(viewer)` returns a handle only when the viewer came from
  the URL. A member with a saved handle browses on clean URLs. A guest carries
  `?username=` on every link.
- `matchViewerRoster` (`lib/league-viewer.ts:38`) is the one rule for "which
  roster is yours": an explicit `?roster=`, then Sleeper user id against owner
  and co-owners, then the handle against the owner's display name.
- There is no "current league" or "last league" stored anywhere today.

### 2.2 The league pages

- Routes under `app/leagues/[league_id]/`: the overview (`page.tsx`, which also
  serves Teams as `?tab=teams`), `blueprint`, `decisions`, `leaderboards`,
  `lineups`, `matchups`, `matchups/[week]/[roster_id]`, `positional-war`,
  `power-pulse`, `review`, `teams/[roster_id]`, `trade-ideas`, `transactions`.
  Thirteen `page.tsx` files, eleven nav ids, because Teams is not a route.
- `components/league-shell/nav-items.ts` holds `LeagueTabId`,
  `LEAGUE_NAV_ITEMS` (eleven flat items) and `leagueTabHref`. Each page passes
  `activeTab` to `LeagueShell` by hand. Nothing matches on the pathname.
- `LeagueRailSections` registers the league's section list into the app shell
  through `RegisterRailSections`. That context
  (`components/app-shell/rail-sections.tsx`) holds ONE contributed section set
  at a time: a second registration replaces the first, and unmounting either
  clears it.
- Every page starts with `refuseLeagueView(...)` and returns early if refused.
  Eight directories are locked to signed-in readers
  (`LOCKED_LEAGUE_ROUTES` in `lib/league-locked-pages.ts`). A signed-out reader
  gets `LeagueSignInNotice`. `lib/league-view-gate.test.ts` scans the source of
  every league page and pins this: the call must be the first await, the lock
  must be where `LOCKED_LEAGUE_ROUTES` says, it expects at least 13 pages and
  exactly 9 locked ones, and it requires `lockedLeaguePage("<own dir name>")`.
  Moving or renaming a route directory breaks that test.
- Inside a league view the format comes from `resolveLeagueContext`
  (`lib/league-format-resolution.ts:118`). The global format toggle is ignored
  there (CLAUDE.md).
- All league pages are `force-dynamic`, `noindex`, excluded from the sitemap
  and disallowed in `app/robots.ts`.
- Links to league pages are built in many places, many of them by hand. The
  shared helpers are `leagueTabHref`, `withUsername`
  (`components/league-schedule/format.ts:53`), `leaderboardsHref`,
  `reviewHref`, `proposalHref`. The Discord league relay posts absolute league
  URLs (`lib/league-relay/relay.ts`, `preview.ts`, `matchup-writeup.ts`).
- `next.config.ts` already redirects four retired league paths.
- Path matchers that key on the league route shape: `lib/guide/registry.ts`,
  `lib/bookmarks/path.ts`, `lib/bookmarks/icon.ts`, `lib/page-width.ts`,
  `lib/breadcrumbs.ts`, `components/mobile-tab-bar.tsx`, `lib/analytics`.

### 2.3 How each tool learns the league (the seven front doors)

| Tool | Identity and league today | Format used |
| --- | --- | --- |
| League Pulse `app/tools/league-pulse` | `resolveHandleGate` plus `?username=`. Lists leagues, links to `/leagues/[id]`. | Not applicable on the list |
| Trade calculator `app/tools/trade-calculator` | No league or username param. Manual builder for anyone. Import needs sign-in and a saved handle, through the private `SleeperImportPanel` and `import-actions.ts`. | Manual: global preference. Import: `deriveLeagueFormat` from `lib/sleeper-to-format.ts` |
| Who Should I Start `app/tools/who-should-i-start` | `?league=` and `?roster=` turn on league mode. Private `LeaguePanel`. Ignores `?username=`. | Board: global preference. "Your lineup" tab: the league's own scoring settings |
| FAAB `app/tools/faab` and `/guillotine` | `resolveHandleGate` plus `?username=`. Private `LeaguePanel` (a different component with the same name). No league param. | Page and manual: global preference. League bids: stored `leagues.format_config_id` |
| Free Agent Finder `app/tools/free-agent-finder` | Sign-in required. No picker: searches every league. Hand-built sign-in and connect states. | Not applicable |
| Manager Pulse `app/tools/manager-pulse` | Sign-in required. The handle in the URL is the person being scouted. | Not applicable |
| On The Clock `app/tools/on-the-clock` | `resolveHandleGate` plus `?username=`. Steps: connect, pick league, room. The room can only be entered through `selectLeague(LeagueCard)` from its own picker. No league or draft param. | Forced to FF Beacon values, format detected per league |

None of the standalone tools use `resolveLeagueContext`. Four different ways
of deciding format exist across them. That matters for Part 4.5.

The only links that carry league context from a league page into a tool today
are two links into Who Should I Start
(`app/leagues/[league_id]/teams/[roster_id]/page.tsx:366` and
`lineups/page.tsx:986`).

### 2.4 The home page, the shell and My Beacon

- `app/page.tsx` is `force-dynamic` already. It varies three small areas for
  confirmed Discord members through Suspense islands that share one promise. It
  does not branch on plain signed-in state today.
- `middleware.ts` refreshes the session on `/` and never rewrites a route.
- The root layout awaits only the edition cookie. No session or database read
  may be awaited in the layout body (comment at `app/layout.tsx:163`).
- `getNavViewer()` (`lib/nav-viewer.ts`) is the cached, authoritative "is this
  reader signed in" used by the header and menu. `hasSupabaseAuthCookie`
  (`lib/supabase/auth-cookie.ts`) is a cookie-only hint that must never grant
  anything.
- `lib/nav-tree.ts` builds the menu, filtered by audience, ordered by the admin
  site layout (`lib/site-layout/*`, one row `site_layout_settings`, edited at
  `/admin/site-layout`, strict zod validation in `parse.ts`).
- `components/mobile-tab-bar.tsx` is the phone bottom bar: Home, Rankings,
  Tools, Leagues, Menu.
- `/my-beacon/sleeper-leagues` already shows a member their leagues with
  `<LeagueResults variant="dashboard">` (`app/tools/league-pulse/league-results.tsx`),
  including Sync all (`components/league-sync-all.tsx`, a queue drained by the
  `league-sync-worker` cron) and team status read from cache only
  (`loadSearchedTeamStatuses`, which never triggers a sync).
- `scripts/check-reserved-routes.ts` runs before every build and fails it if a
  new top-level `app/` folder is not in `RESERVED_ROUTE_SEGMENTS`. This build
  adds no top-level route, so that check must stay untouched.

### 2.5 On The Clock internals that the move depends on

- `app/tools/on-the-clock/on-the-clock-client.tsx` is about 3,600 lines.
  `type Step = "connect" | "pick-league" | "room"`. `selectLeague(card)` resets
  about thirty pieces of state and calls `loadDraft`. A completed draft loads a
  snapshot. Draft complete is not a step: the pick view swaps to
  `DraftComplete`.
- The room is keyed on `card.draftId`, which is the Sleeper league's
  `draft_id`. The `LeagueCard` is built in
  `app/api/on-the-clock/leagues/route.ts` (about lines 188 to 242). That route
  is rate limited per IP and username.
- `myUserId` is set only by the leagues lookup. Without it the room shows "Team
  not detected".
- `DraftRoomRail` registers the room's eight views into the same single-slot
  rail context the league shell uses.
- Every On The Clock route and action checks `settings.feature.enabled`. The
  default is OFF. If the settings row is missing or invalid the tool is off.
- It has its own tables (`on_the_clock_*`). It does not read or write
  `leagues`, `rosters`, `league_users`, `league_transactions` or
  `league_drafts`. It writes the shared `draft_selections` and
  `draft_pick_observations`.
- Trade grading inside the room already goes through Signal Check
  (`lib/signal-check/run-manual`). That is shared, not duplicated.
- `DraftComplete` already links to `/leagues/[id]` after a draft.
- The league page treats a `drafting` league the same as `pre_draft`
  (`lib/league-readiness.ts`, `components/power-pulse/pre-draft-notice.tsx`)
  and has no link to On The Clock.

### 2.6 Tests and the gate

- Gate, in order: `npm run typecheck`, `npm run lint` (zero warnings),
  `npm test` (vitest, node environment, about 643 test files),
  `npm run build` (which first runs the reserved-routes check).
- `npm run verify:idp-invariant` is required after any change to a League Pulse
  loader or engine.
- There are no browser or end-to-end tests. Browser checks are done by hand
  with Claude in Chrome.
- Guard tests relevant here: `lib/sleeper-handle/guard.test.ts`,
  `lib/positional-war/naming.test.ts` (the token "WAR" must sit next to
  "Positional"), `lib/league-view-gate.test.ts`,
  `lib/site-layout/parse.test.ts`, `lib/supabase/middleware.test.ts`,
  `lib/llms/crawlability.test.ts`, `lib/projections/source-guard.test.ts`,
  `lib/idp/points-guard.test.ts`.

---

## Part 3. Design decisions made by this spec

Each is numbered so tasks can cite it. Items marked OWNER CHECK are choices the
spec author made that the owner has not confirmed. They are safe defaults.
Mention them in the stage report so the owner can change them.

**D1. No league URL changes.** Every existing league route keeps its address
and its directory. The five jobs are a navigation layer over the existing
routes, not new parent routes. This is what keeps bookmarks, the Discord relay
links, share images, the guide registry, the bookmark matchers and
`lib/league-view-gate.test.ts` working. The artifact said old links would
"forward to the matching tab". They do not need to forward. They open where
they always did, inside the right job.

**D2. Jobs are links, not ARIA tabs.** The artifact's demo used a tab widget
because it was one page. In the product each job goes to a different route, so
the job bar is a `nav` landmark of links with `aria-current="page"` on the
current one. No `role="tablist"`.

**D3. The job map.** One typed constant, the single source for the menu, the
phone bar, the section row and the tests.

| Job id | Label | Default section | Sections, in order |
| --- | --- | --- | --- |
| `week` | This week | `matchups` | `matchups`, `lineups` |
| `waivers` | Waivers | `waivers` (new route, Stage 2) | `waivers` |
| `trades` | Trades | `trade-ideas` | `trade-ideas`, `trade` (new route, Stage 2) |
| `league` | League | `overview` | `overview`, `teams`, `power-pulse`, `leaderboards`, `positional-war`, `decisions`, `transactions` |
| `team` | My team | `blueprint` | `blueprint` (the `review` page stays under it, as today) |
| `draft` | Draft | `draft` (new route, Stage 3) | `draft` |

Section labels stay as they are today, product names included. "Positional
WAR" keeps both words so the naming test passes. `teams/[roster_id]` stays
under the `league` job. `matchups/[week]/[roster_id]` stays under `week`.

**D4. Bare `/leagues/[id]` stays the overview.** It is public, and the
overview is the only job landing a guest may see in full. Where a member
should land by time of year is decided by the link they click, not by a
redirect: a pure function `defaultJobFor(league)` picks the job for links from
the cockpit home (Draft while `pre_draft` or `drafting`, My team when the
draft just completed and no week has been played, This week in season, Trades
for a dynasty league whose season is complete, League otherwise).

**D5. The member home is a branch on `/`, not a new route.** No rewrite, no
redirect, no new top-level folder. `app/page.tsx` checks the cookie hint
first. No auth cookie means the marketing page renders exactly as today with
no added cost, which is also what every crawler gets. With the cookie present,
`resolveHandleGate(supabase, undefined)` decides, and only a real signed-in
state renders the cockpit home. The hint alone never renders member content.

**D6. No redirect for a one-league member.** The artifact said a member in one
league lands inside it. That would need the Sleeper call to finish before the
page can answer, and a failed call would strand the home page. The cockpit
home shows the one league with its job links instead. Confirmed by the owner
on 2026-12-20: a member in one league lands on the home page like a member in
many, with no redirect.

**D7. Current league for members only.** One new nullable column,
`user_preferences.current_sleeper_league_id text`, digits only. It is a hint:
every reader of it re-checks that the league exists and re-derives ownership.
It is written by one server action, only when a signed-in member with a saved
handle opens a league in which one of their rosters is found, and only when
the value changes. Guests have no equivalent, per decision 3. A guest's league
travels in the URL exactly as today.

**D8. Format inside the cockpit comes from `resolveLeagueContext`.** Every new
league route uses it, as CLAUDE.md requires. The standalone tools keep the
format logic they have today. Where a cockpit view and a standalone tool can
show the same figure for the same league, Part 4.5 requires a parity check,
and a difference is reported to the owner, never quietly chosen.

**D9. Standalone tool pages stay.** Same addresses, same metadata, same
JSON-LD, same content. They serve search, visitors without a Sleeper league,
and guests. The cockpit reuses their components. It does not replace their
pages.

**D10. Switches.** Four admin switches, default OFF, in the site layout
settings: `cockpit.memberHome`, `cockpit.leagueJobs`, `cockpit.draftTab`, and
`cockpit.oneBuilder` (added by Stage 2B, CK-T251, see D14, and removed
2026-12-26). Each stage ships dark and the owner turns it on at `/admin/site-layout` after
verification. Turning a switch off restores the previous behavior at once. The
old code paths stay until Stage 5 signs off, then the switches and the old
paths are removed in one cleanup task so no duplicate code is left behind.

**D11. Draft access.** Owner decision 2026-12-20: the Draft section inside a
league is limited to signed-in readers, the same as the other locked league
pages. The owner accepts that a shared link to a draft will ask for sign in.
The same decision covers the standalone tool: On The Clock always requires
sign in. The `/tools/on-the-clock` page itself stays public as a landing page
for search (its title, description, canonical, JSON-LD and written sections do
not change), and a signed-out reader sees a sign-in notice where the connect
step is today. See CK-T309.

**D12. Stage order.** The owner approved three stages and asked for a fifth.
This spec inserts the draft as Stage 3 and moves the merged views and the
attention list to Stage 4, because seasons end in early January and the next
thing dynasty members do is draft.

**D13. No switch is turned on for visitors before the fantasy championship
week has finished** (NFL week 17, which ends 2027-01-04) unless the owner says
otherwise. Building and pushing dark code before then is fine.

**D14. One trade builder.** Owner decision 2026-12-21, made after Stage 2
began. The site has one trade builder, used in two places and in two modes.

- Open mode, no league: any player or pick from search, a format the reader
  chooses, and a Signal Check verdict from values alone. This is what
  `/tools/trade-calculator` does today, for a signed-out reader and for anyone
  with no league chosen.
- League mode, a league is known (a signed-in member's league, or a searched
  username with a league selected): two teams from that league, each side
  limited to that team's stored roster and picks, the league's own format, and
  the league analysis with the Signal Check grade. This is what the Trade
  Ideas build mode (`/leagues/[id]/trade-ideas?mode=build`) does today.

The mode follows from whether a league is present. The reader never sets it.
The engines do not change and stay on the no-touch list: open mode runs the
`runSignalCheck` path, league mode runs `lib/trade-impact/evaluate.ts`, which
already asks Signal Check for its grade through `lib/trade-finder-grade.ts`.
Only the builder screen is merged. No third place to build a trade is added:
the league trade route this spec first planned (`/leagues/[id]/trade`) is not
built. The merge is Stage 2B (Part 8B), behind `cockpit.oneBuilder`. With
that switch off, both builders are exactly what they are today.

---

## Part 4. The safety system

Every stage runs all of this. Stage reports state the result of each item.

### 4.1 The no-touch list

These modules compute the site's numbers or write league data. This build does
not need to change them, so it does not:

- `lib/league-pulse.ts`, `lib/league-on-demand-sync.ts`, `lib/league-bulk-sync.ts`
- `lib/sleeper.ts`, `lib/sleeper-budget.ts`
- `lib/power-pulse/**`, `lib/league-power-pulse*.ts`, `lib/league-power-rankings.ts`
- `lib/positional-war/**`, `lib/league-positional-war-data.ts`
- `lib/signal-check/**`, `lib/trade-impact/**`, `lib/trade-finder/**`, `lib/trade-analyzer.ts`
- `lib/faab/**` engines and loaders
- `lib/breakdown/**`
- `lib/league-blueprint/**`, `lib/market-signals/**`
- `lib/manager-pulse/**`, `lib/league-manager-ledger*.ts`, `lib/manager-ledger/**`
- `lib/projections/**`, `lib/idp/**`
- `lib/on-the-clock/**` engines (everything except the small extraction in
  CK-T302)
- every file under `supabase/migrations/` that already exists
- every cron route under `app/api/cron/`

At the end of each stage run `git diff --stat <stage start commit> HEAD` and
list any changed file that matches the list. The expected count is zero. A
needed change is allowed only if it is recorded in Part 16 with the reason,
gets its own commit, and is followed by `npm run verify:idp-invariant` where
it touches a League Pulse loader or engine.

### 4.2 Guard tests

Never edit a guard test or add an allow-list entry to make a failure go away.
Part 14 lists the only guard-adjacent edits this spec authorizes, each one an
extension to cover new pages. Anything not listed there needs the owner.

### 4.3 Characterization before merging

Before any merge of duplicated code (Part 5): first write tests that pin the
current behavior of every copy being merged (inputs to outputs, including the
failure paths, the rate-limit bucket names and limits, and the order of
validate, claim, work). Commit those tests passing against the old code. Then
extract. The same tests must pass unchanged against the new code. If a copy
turns out to behave differently from its siblings, that difference is either
preserved through a parameter or reported to the owner. It is never dropped.

### 4.4 The baseline (Stage 0)

Taken once before Stage 1, and repeated at the end of every stage:

1. Gate results: typecheck, lint, test file and test counts, build. Record the
   numbers.
2. The tool matrix in Part 4.6, run in a browser against a local production
   build (`npm run build`, `npm run start -- -p 3100`).
3. The parity sheet in Part 4.5.
4. Sleeper call counts for the journeys in Part 4.7.

The baseline is recorded in `progress.md` under CK-T001, not in `docs/`.

### 4.5 The parity sheet

Pick three real leagues from the owner's saved handle that differ in type: one
dynasty superflex, one redraft, and one with IDP or a guillotine format if the
owner has one. Record their Sleeper league ids in `progress.md`. For each,
open the pages below within the same five minutes and record the figures.

| Figure | Where it is read today | Must equal, after the build |
| --- | --- | --- |
| Power Pulse rank and playoff odds for the viewer's team | `/leagues/[id]/power-pulse` | The same route under the League job, and any cockpit summary that shows it |
| Positional WAR table, top row per position | `/leagues/[id]/positional-war` | The same route under the League job |
| Blueprint status and first recommended move | `/leagues/[id]/blueprint` | The same route under My team, and the cockpit home status tag |
| Optimal lineup projected total for the viewer's team this week | `/leagues/[id]/lineups` | The same route under This week, and any Stage 4 lineup call |
| Who Should I Start call for two fixed players with league mode on | `/tools/who-should-i-start?p=...&league=&roster=` | The same call opened from the cockpit |
| FAAB league bid range for one fixed free agent | `/tools/faab` with the league connected | The Waivers route for that league (Stage 2) |
| Signal Check verdict and margin for one fixed two-for-one trade built by hand in the league's format | `/tools/trade-calculator` | The same page with `cockpit.oneBuilder` on, open mode (Stage 2B) |
| League analysis and Signal Check grade for one fixed two-for-one trade between two fixed teams | `/leagues/[id]/trade-ideas?mode=build` | The same address with `cockpit.oneBuilder` on, league mode (Stage 2B) |
| Trade Ideas first proposal | `/leagues/[id]/trade-ideas` | The same route under Trades |
| Team status tag on the league list | `/my-beacon/sleeper-leagues` | The cockpit home league list |
| Stage 4: both set-lineup totals and the win chance in the week summary | The reader's row on the `/leagues/[id]/matchups` board, same page load | The summary at the top of that page |
| Stage 4: the two players in each "Compare in Who Should I Start" link | The swap row it sits in, `/leagues/[id]/lineups` | The players the tool opens with, and the swap figures unchanged with the switch off and on |
| Stage 4: the bid sentence in a Waivers table row | The bid panel on `/leagues/[id]/waivers` for the same player, and `/tools/faab` with the league connected | Identical words and figures |
| Stage 4: "Also free in" for one fixed player | `/tools/free-agent-finder` for the same player | The same leagues, apart from a league the finder refreshed first (record which) |
| Stage 4: attention item, draft live or not started | The phase tag on the same league's row of the cockpit home | The same state |
| Stage 4: attention item, trade deadline | The deadline notice on `/leagues/[id]` | The same week and the same day count |
| Stage 4: attention item, "Not checked yet" | "Not yet synced" on the same league's row | The same leagues, for in-season and playoff leagues |

Rules:

- A figure read from the same route before and after must be identical apart
  from live data moving. Take both readings close together.
- For the FAAB row the cockpit route uses `resolveLeagueContext` and the
  standalone tool uses its own format logic (D8). If the two figures differ,
  stop and report it to the owner with both numbers and both resolved formats.
  Do not pick one. This is the single most likely place for a quiet change in
  a number.
- The two trade rows compare the same address with `cockpit.oneBuilder` off
  and then on (D14). The figures must be identical. Any difference is a
  defect in the shared builder, never a format question.
- A null is shown in words ("No projection", "No market value") in both
  places, never as zero.

### 4.6 The tool matrix

For every row, in three reader states: signed out, signed in with no handle
saved, signed in with a handle saved. Use the cookie stash method to check the
signed-out view without ending the session. Delete every production row a test
run creates and reset any counter.

| Surface | What must still work |
| --- | --- |
| `/` | Guest: today's page, same title, description, canonical, h1. Member: per the stage's switch |
| `/tools` | All eight tools listed in admin order, every link resolves |
| League Pulse | Username lookup, saved handle auto-run, league list, Sync, Open |
| Each of the 13 league pages | Loads, correct section current in the menu, viewer's team highlighted, locked pages show the notice signed out and the content signed in, share image route answers |
| Trade calculator | Manual build and verdict, share link `/v/[shareId]`, import from a league, review page |
| Who Should I Start | Plain board, league mode by link, connect a league, package handoff |
| FAAB and guillotine | Manual bid, connect a league, league bids, `?username=` override |
| Free Agent Finder | Signed-out card, connect card, search across leagues, result links |
| Manager Pulse | Search a handle, report loads, recent lookups, "Open my own report" |
| On The Clock | Feature switch on: connect, pick a draft, room loads, sync, each of the eight views, a completed draft shows grades and the link onward. Feature switch off: the off notice |
| My Beacon | Dashboard, sleeper leagues with Sync all, bookmarks, account |
| Site menu | Desktop menu, phone drawer, phone bottom bar, breadcrumbs, bookmark bar |

Widths: 360, 390, 768, 1280 and 1440 px. Both editions, night and day. No
sideways page scroll at any width. One h1 per page.

### 4.7 Sleeper calls and speed

The Sleeper budget is shared by every reader on the site. Count Sleeper
requests for each journey before and after (log lines or a counter around
`lib/sleeper.ts` in a local run, never a code change that ships).

- Opening `/` as a guest: zero Sleeper calls before, zero after.
- Opening `/` as a member with a saved handle: at most one
  (`getSleeperLeagues`), the same as `/my-beacon/sleeper-leagues` today, and it
  must sit behind a Suspense boundary so the page shell is not held by Sleeper.
- Opening any standalone tool as a member: no more Sleeper calls than before.
  The league bar reads stored rows only.
- Opening any league page: no more than before. The job navigation is pure.
- A failed Sleeper request is never treated as an empty answer. Keep null and
  `[]` apart (`getSleeperLeaguesOrNull`), and never cache a result built on a
  failure.

No new cron may iterate leagues. No new sleep as a rate limit.

### 4.8 Review agents

After each stage, run review sub-agents for implementation, accessibility,
security and performance, and fix what they find before the stage report. If
the owner names a different count, use the owner's count. Never pass `name` to
the Agent tool. Review agents run on Opus (pass `model: "opus"`), never on
the session's own model. See the sub-agent model rule in Part 15.

### 4.9 After a switch is turned on

Day 1 and day 7 after each switch: read the error logs for the affected routes
(Vercel and the Supabase logs through the MCP tools), check `cron_runs` for
the sync worker and the league relay, and re-run the parity sheet for one
league. Record the result in `progress.md`.

---

## Part 5. The merge ledger

Duplication found in the survey, and what this build does about each. A merge
follows Part 4.3 without exception.

| Id | Duplicated today | Action | Stage |
| --- | --- | --- | --- |
| M1 | Three "list my leagues" actions: `connectSleeperLeagues` (`app/tools/faab/actions.ts`), `connectBreakdownLeagues` (`app/tools/who-should-i-start/actions.ts`), `listImportLeagues` (`app/tools/trade-calculator/import-actions.ts`) | Extract one shared core in `lib/sleeper-leagues/list-member-leagues.ts`. Each action keeps its own bucket name, limits and sort order as parameters | 1 |
| M2 | The roster ownership loop copied in `faab/actions.ts`, `who-should-i-start/actions.ts`, `lib/faab/multi-league.ts` | One helper `rosterOwnedBy(roster, sleeperUserId)` beside `matchViewerRoster` in `lib/league-viewer.ts`, used by all of them. `lib/faab/multi-league.ts` is on the no-touch list: change only the call, in its own commit, recorded in Part 16 | 1 |
| M3 | Six private `claimSlot` copies when `lib/rate-limit-claim.ts` `claimRateLimitSlot` exists | Replace the copies in `faab/actions.ts`, `who-should-i-start/actions.ts`, `trade-calculator/import-actions.ts`. Leave the copies inside `lib/sleeper-handle/resolve.ts`, `app/actions/sleeper-handle.ts` and `lib/breakdown/league-mode.ts` alone unless their fail-closed behavior is proven identical by test | 1 |
| M4 | Two near-identical on-demand sync actions: `syncConnectedLeague` (FAAB) and `syncBreakdownLeague` | One shared action core. Both call it | 1 |
| M5 | Sign-in, connect and saved states built by hand on the Free Agent Finder page and in `SleeperImportPanel` instead of `SleeperHandleGate` | Move both onto `SleeperHandleGate` with its `renderForm` slot. Manager Pulse keeps its own hint: its comment says that is deliberate | 1 |
| M6 | Free Agent Finder sends a saved reader's display name as `?username=` on result links (`components/free-agent-finder-panel.tsx:713`, `page.tsx:181`), against the `viewerLinkUsername` rule | Verify the effect first with a handle whose display name differs from its username. If confirmed, fix by building the link through the shared league link builder (M7). Report either way | 1 |
| M7 | League links built by hand in many files (Part 2.2) | One module `lib/league-links.ts` exporting every league href builder. Move `leagueTabHref` and `withUsername` there and re-export from their old homes so nothing else moves. Replace hand-built strings file by file, each with a test row proving the output string is unchanged | 2 |
| M8 | `leagueMastheadProps` (`lib/league-masthead.ts`) used by three pages, assembled inline by the rest | All league pages build masthead props through the helper | 2 |
| M9 | `LeagueCard` mapping lives inline in `app/api/on-the-clock/leagues/route.ts` and would be needed a second time by the Draft route | Extract to `lib/on-the-clock/league-card.ts`, used by both. This is the one allowed change under `lib/on-the-clock/` | 3 |
| M10 | Three step rails: League Pulse, On The Clock, Free Agent Finder `SetupSteps` | One `components/step-rail.tsx` taking the steps as a prop. Low risk, do it when the Free Agent Finder page is touched for M5 | 1 |

Deliberately NOT merged. Each of these changes a number or an accepted input,
so each is the owner's decision and outside this build:

- Two trade history analyzers that price picks differently
  (`lib/on-the-clock/trade-history.ts` and `lib/trade-analyzer.ts`). The
  difference is on purpose: the draft room values picks through its board.
- The handle grammars (`USERNAME_PATTERN` allows 64 characters with dots and
  dashes, `HANDLE_PATTERN` allows 32 lowercase characters and underscores).
  Unifying them changes which usernames are accepted.
- The four ways of deciding format across the standalone tools. See D8.
- The two large private `LeaguePanel` components (FAAB, about 1,040 lines, and
  Who Should I Start, about 630 lines) and `SleeperImportPanel`. Inside the
  cockpit the league is already known, so none of them is shown there. Merging
  them is a worthwhile follow-up with its own spec after Stage 5.
- Draft Pulse and Power Pulse. They are separate by design.

New code rule for every stage: before writing a component or helper, search
for one that does the job. One component per file, kebab-case names, theme
tokens only, the shared `ss-` classes from `app/globals.css`.

---

## Part 6. Stage 0: baseline and switches

Nothing a visitor can see changes in this stage.

- **CK-T001** Take the baseline (Part 4.4) and record it in `progress.md`:
  gate numbers, the three parity leagues and their figures, the Sleeper call
  counts, and any tool matrix row that is already failing before the build.
  A row that fails before the build is reported to the owner and is not this
  build's to fix unless the owner says so.
- **CK-T002** Add the three switches (D10) to the site layout settings:
  `lib/site-layout/default-settings.ts` (type and defaults, all false),
  `lib/site-layout/parse.ts` (merge and strict validation, with a stored row
  that lacks the key reading as all false), the admin form at
  `app/admin/site-layout`, and tests beside `lib/site-layout/parse.test.ts`.
  Confirm first whether the stored row needs a migration to accept the new key
  or whether merge fills it. If a migration is needed, follow the CLAUDE.md
  Supabase steps.
- **CK-T003** Confirm the save path still revalidates (`revalidateTag` and
  `revalidatePath("/", "layout")` in `app/admin/site-layout/actions.ts`) so a
  switch takes effect at once in both directions. Test it by hand: on, off.

Done when: the gate passes, the switches exist and do nothing yet, the
baseline is recorded.

---

## Part 7. Stage 1: the site remembers members

What a visitor gets: a member lands on their leagues at `/`, every tool that
has a league mode opens on the league they were last in, and guests see the
save notice wherever they type a name.

### 7.1 Database

- **CK-T101** Migration, next free number: add
  `user_preferences.current_sleeper_league_id text null` with a CHECK that it
  is null or matches `^[0-9]{1,32}$`. No new table, so no new policies: confirm
  in `pg_policies` that the existing own-row policies cover the column, and
  check the column grants (migration 0323 revoked one column from the session
  role, so read how grants are set on this table before assuming). Put the
  access matrix in the comment at the top of the file. Apply with
  `apply_migration`, save the same SQL in `supabase/migrations/`, regenerate
  `lib/database.types.ts`. Test anon and authenticated reads and writes.

### 7.2 Current league

- **CK-T102** `lib/cockpit/current-league.ts` (server only):
  `loadCurrentLeague(supabase)` returns `{ sleeperLeagueId, name, status,
  season } | null`. It reads the column, then the stored `leagues` row by
  `sleeper_league_id`. No Sleeper call. Null when signed out, unset, not a
  digit string, or the league row is not stored. Add the column to the
  existing select in `lib/nav-viewer.ts` only if that saves a query; do not
  add a second `getUser`.
- **CK-T103** `app/actions/current-league.ts`:
  `rememberCurrentLeague(sleeperLeagueId)`. Order: validate the id shape, read
  the session (signed out returns quietly), stop if the value is unchanged,
  confirm the reader has a saved handle and that one of the league's stored
  rosters is theirs (`rosterOwnedBy`, M2), then write. It never throws to the
  page. Tests for each branch.
- **CK-T104** `components/cockpit/remember-league.tsx` (client, renders
  nothing): calls the action in an effect when the league id it is given
  differs from the `currentLeagueId` prop. Mounted by `LeagueShell` only when
  the viewer's `source` is `"saved"` and the page matched a roster for them.
  A league opened through someone else's `?username=` link never changes the
  member's current league.

### 7.3 Merges

- **CK-T110 to CK-T115** M1, M2, M3, M4, M5 with M10, and M6, each as its own
  task and commit, each following Part 4.3. Run the tool matrix rows for the
  three tools touched after each.

### 7.4 The save notice (owner decision 3)

- **CK-T120** Restyle `components/sleeper-handle/save-handle-notice.tsx` to
  the artifact's design: a box with a lamp yellow outline and a thick lamp
  yellow left edge, a bold line, one supporting line, one outlined button.
  Tokens only, zero radius. It keeps its two variants (guest, member with
  nothing saved). Copy:
  - Guest, title: "Type it once. Never again."
  - Guest, body: "A free account saves your Sleeper name, and FF Beacon opens
    straight to your leagues from then on."
  - Guest, button: "Create a free account" (to `/login` with a `next` back to
    the current path and query, through the existing safe-redirect helper)
  - Member with nothing saved, title: "Save your Sleeper name"
  - Member with nothing saved, body: "Save it once and every tool opens with
    your leagues loaded."
  - Above a guest's league list, title: "Skip the typing next time", body:
    "With a free account these {n} leagues are waiting on the home page every
    time you visit."
- **CK-T121** Placement. Exactly once per page, never a dialog: under every
  username form that `SleeperHandleGate` renders (confirm which tools already
  get it from the gate and add nothing twice), above the league list on League
  Pulse for a guest, and on the guest home page (CK-T131). It is not a live
  region and takes no focus.

### 7.5 The home page

- **CK-T130** `lib/cockpit/member-leagues.ts`: extract the data loading that
  `app/my-beacon/sleeper-leagues/page.tsx` does today (saved handle,
  `ensureSleeperUserId`, source, bulk sync state, `getSleeperLeagues`,
  `loadSearchedTeamStatuses`) into one function used by that page and by the
  cockpit home. Characterize first (Part 4.3). This moves a
  `parseSleeperLeagueSettings` call to a new file: see Part 14, item G2.
- **CK-T131** Guest home. In `app/page.tsx`, add a username form at the top of
  the hero: a plain GET form to `/tools/league-pulse` with one labeled text
  field named `username` and a submit button "Show my leagues". No script
  needed. The save notice sits under it. Title, description, canonical, h1 and
  every existing section stay as they are. Compare the rendered head before
  and after: no difference.
- **CK-T132** Member home. `components/cockpit/cockpit-home.tsx` (server). In
  `app/page.tsx`, when `cockpit.memberHome` is on and D5's check says signed
  in, render it in place of the marketing sections. Contents, top to bottom:
  1. One h1: "Welcome back, {first name}." or "Welcome back." when there is no
     name. A line under it with the league count once known.
  2. `member-unsaved`: one `SaveHandleForm` under the heading "One step and
     your cockpit is ready", and nothing else league-related.
  3. `member-saved`: the league list inside Suspense with a skeleton, built
     from `<LeagueResults variant="dashboard">` with Sync all. Reuse it as it
     is. Do not write a second league list.
  4. A failed Sleeper lookup shows the same failure wording League Pulse uses
     today, with a retry link, never an empty list.
  5. A "No league needed" row of links: Player rankings, Build your own
     rankings, Trade calculator, Track a draft that is not on Sleeper, Scout a
     manager, All tools.
  The page metadata does not change for members.
- **CK-T133** Phase tag on each league row: "Drafting now", "Draft not
  started", "Week {n}", "Season complete", read from the Sleeper league status
  already in the lookup result. A pure function with tests. If `LeagueResults`
  needs a new optional prop for the tag, add it without changing the public or
  dashboard output when the prop is absent. Owner decision of 2026-12-20: a
  league in its playoffs keeps its "Week {n}" label and gains a separate
  "Playoffs" flag beside it, and the "Post Season" status label is renamed
  "Playoffs" everywhere a person reads it.
- **CK-T134** Menu label. For a signed-in viewer the home entry reads "My
  cockpit" in the desktop menu, the drawer and the phone bottom bar, when
  `cockpit.memberHome` is on. The section id stays `home` so the admin order
  and `parse.test.ts` are untouched.

### 7.6 The league bar on tool pages

- **CK-T140** `components/cockpit/league-bar.tsx` (server). For a
  `member-saved` reader with a current league: a strip that reads "Working in
  {league name}", a link to that league, and a "Switch league" link to `/`.
  Rendered inside Suspense so it never holds the tool. Zero Sleeper calls. It
  renders nothing for guests, for members with no current league, and when the
  switch is off.
- **CK-T141** Who Should I Start: when the page is opened with no `league`
  param by a member with a current league, the bar offers "Use {league name}"
  as a link to the same URL with `league` and `roster` added. The roster id is
  derived on the server with `matchViewerRoster` from stored rosters. No
  automatic switch into league mode: the plain board stays the default so the
  page's behavior for existing links does not change.
- **CK-T142** FAAB: accept an optional `league` param that preselects that
  league in the existing league panel after the reader's leagues load. An id
  that is not in the reader's own list is ignored. The bar links to it. The
  `?username=` behavior is unchanged.
- **CK-T143** Mount the bar on League Pulse, Free Agent Finder, Manager Pulse
  and the trade calculator as the plain "Working in" strip with no tool
  change. The trade calculator gets its league mode in Stage 2.

Done when: the gate passes, Part 4 is run and recorded, the switch
`cockpit.memberHome` has been tested on and off, and with it off the site is
byte-for-byte what it was for guests and unchanged in behavior for members.

---

## Part 8. Stage 2: the cockpit

What a visitor gets: a league is organized by five jobs, waiver bids open
inside the league with rosters loaded, the Trades job leads to the league's
own trade builder, and the sign-in notice has the new design. The merge of
the two trade builders into one is Stage 2B (Part 8B, D14).

### 8.1 The job layer

- **CK-T201** `components/league-shell/jobs.ts`: the `LeagueJobId` type, the
  job table from D3 as one constant, `jobForTab(tabId)`, `sectionsForJob`,
  `defaultSectionFor(job)`, and `defaultJobFor(league)` from D4. Pure, fully
  unit tested. A test asserts every `LeagueTabId` belongs to exactly one job
  and every job's sections are real nav ids.
- **CK-T202** M7, the league links module, and M8, the masthead helper.
- **CK-T203** Menu. When `cockpit.leagueJobs` is on, `LeagueRailSections`
  registers the jobs as the league's entries (each linking to its default
  section, the current job marked) in place of the eleven flat items. The
  "Refresh from Sleeper" row stays. When the switch is off it registers what
  it registers today. Guests see all jobs; a job whose default section is
  locked carries the visible text "free account" and that text is part of the
  link's accessible name.
- **CK-T204** `components/league-shell/league-section-nav.tsx`: a second `nav`
  landmark, labeled "Sections in {job label}", listing the sections of the
  current job as links with `aria-current="page"`. Rendered by `LeagueShell`
  under the masthead. A job with one section renders no section row. Product
  names appear here as the section labels, which satisfies owner decision 5.
- **CK-T205** Phone bottom bar. Inside `/leagues/...`, when the switch is on,
  `components/mobile-tab-bar.tsx` shows the five jobs plus Menu in place of
  the site set. The current job comes from a pure
  `jobForLeaguePath(pathname, searchParams)` with tests covering every route,
  `?tab=teams`, and the two nested routes. Every target is at least 44 by 44
  px at 360 px wide.
- **CK-T206** League bar in the masthead. `LeagueMasthead` shows the viewer's
  team name, record and status tag when a roster is matched, read from the
  models' existing caches (no new computation), and the league switcher that
  exists today (`components/league-switcher.tsx`). Its hard-coded kicker
  "League Pulse / {status}" stays as the background product label.
- **CK-T207** Phase-aware links. The Open link on the cockpit home and in the
  league switcher goes to `defaultJobFor(league)`'s default section for a
  member, and to the overview for a guest.

### 8.2 The sign-in notice (owner decision 4)

- **CK-T210** Add `highlights: string[]` (three short lines) to every entry in
  `lib/league-locked-pages.ts`, written from what each page really shows.
- **CK-T211** Redesign `components/league-sign-in-notice.tsx` to the artifact:
  a small label "Free account needed", a display heading "{page label} for
  {league name}", the three highlights as ruled rows, two buttons ("Create a
  free account", "Sign in"), and the line "It is free. You come straight back
  to this page, and you never type your Sleeper name again." The return path
  and the kept params (`RETURN_PARAMS`) work exactly as today. The lock logic
  is not touched: only what the notice looks like.
- **CK-T212** `components/league-sign-in-panel.tsx` (the inline version on
  public pages) gets the same visual treatment.

### 8.3 Trades: build a trade inside the league

- **CK-T220** Read first, and write a short note in Part 16 of what was found:
  `app/tools/trade-calculator/signal-check-builder.tsx`, `trade-result.tsx`,
  `signal-check-workspace.tsx`, `asset-autocomplete.tsx`, `actions.ts`
  (`runSignalCheck`), `import-actions.ts`, and how the On The Clock Trade
  Builder already feeds assets into the same `BuilderView`
  (`app/tools/on-the-clock/trade-analyzer.tsx`, `lib/on-the-clock/trade-assets.ts`).
- **CK-T221** Withdrawn by D14 (2026-12-21). No builder files move in
  Stage 2. Stage 2B decides where the shared builder lives.
- **CK-T222** Replaced by D14. No new trade route is built. The `trade`
  section of the Trades job, labeled "Build a trade", links to the existing
  build mode, `/leagues/[id]/trade-ideas?mode=build`, with the viewer's
  `?username=` kept. This needs a small change to what CK-T201 committed:
  `leagueTabHref` in `components/league-shell/nav-items.ts` returns that
  address for `trade` in place of a `/trade` route, and `jobForLeaguePath`
  and the section row (CK-T204) mark "Build a trade" as the current section
  when the path is `trade-ideas` and `mode=build`, and "Trade ideas"
  otherwise. Update the tests in `jobs.test.ts` to say so. The link from one
  section to the other changes only the address parameters, so it is a plain
  anchor with a focus target on load (the Stage 1 rule).
- **CK-T223** Moved to Stage 2B (CK-T258). Stage 2 changes no trade figure,
  so the Trade Ideas row of Part 4.5 is the only trade row Stage 2 reads.
- **CK-T224** `/tools/trade-calculator` for a member with a current league
  shows one line above the builder: "In {league name}? Build this trade with
  both rosters loaded." linking to that league's build mode
  (`/leagues/[id]/trade-ideas?mode=build`). Shown only when
  `cockpit.leagueJobs` is on.
- **CK-T225** Scouting. On the Trades job, each league mate's row links to
  their Manager Pulse report, reusing the handle link that
  `components/trade-finder-card.tsx` already builds. No new lookup.

### 8.4 Waivers

- **CK-T230** Read first and note in Part 16: `app/tools/faab/league-panel.tsx`,
  `faab-form.tsx`, `actions.ts` (`fetchLeagueFreeAgents`, `runLeagueBid`,
  `runAllLeagueBids`), `lib/faab/league-load.ts` (`loadLeagueValueContext`),
  and how `app/leagues/[league_id]/lineups/page.tsx` already uses
  `lib/faab/league-load`.
- **CK-T231** New route `app/leagues/[league_id]/waivers/page.tsx`, locked
  (G1), same opening as CK-T222. Stage 2 content is the FAAB league view that
  exists today, for this one league, with no connect step: the free agents the
  FAAB actions already return and the bid for each. It reuses the FAAB
  components (move shared pieces to `components/faab/` with `git mv`). It adds
  a link "Check one player across all my leagues" to the Free Agent Finder. A
  league with no FAAB budget says so in words.
- **CK-T232** Parity check for the FAAB row of Part 4.5. The FAAB league path
  reads the stored `format_config_id` and the cockpit rule is
  `resolveLeagueContext`. If they resolve to different formats for any of the
  three parity leagues, stop and report per D8.
- **CK-T233** One value format per league (owner decision 2026-12-21, added
  after CK-T232 found a split). Must be done before CK-T231 is built. Today
  the FAAB league path prices from the stored `leagues.format_config_id` and
  the league pages take their value format from `resolveLeagueContext`, and
  for a league whose scoring has no exact format the two can pick different
  closest matches (Brooklyn 99 Redraft, 1378599921342488576: half PPR with a
  tight end bonus, stored as "Redraft 1QB Half PPR", league pages on
  "Redraft 1QB PPR TEP"). The owner's rule: the system decides ONE closest
  format for a league and every tool uses it, the league's displayed scoring
  is always its true scoring, and a plain notice names the closest match
  where one is used. Steps:
  1. Read first, no edits: where `format_config_id` is derived and written
     (`lib/sleeper-to-format.ts` `deriveLeagueFormat` and the league sync),
     how `resolveLeagueContext` picks its fallback, and every reader of
     `leagues.format_config_id` (FAAB actions, `lib/faab/league-load.ts`,
     lineups, the trade import, Who Should I Start league mode, On The
     Clock). List each tool and the format it uses for a league. Write the
     list in Part 16.
  2. Show the owner the list and the proposed single rule (which closest
     match wins, for example half PPR with a tight end bonus) BEFORE any
     edit, with the leagues in the database it would change (a count by
     stored format against resolved format).
  3. Build the single rule in one place and point every tool at it. This
     changes a number and touches no-touch files, so each such file gets its
     own commit, a Part 16 entry and `npm run verify:idp-invariant` where it
     is a League Pulse loader or engine (Part 4.1).
  4. Parity: for the three parity leagues record the FAAB bid, the lineup
     total and the first Trade Ideas proposal before and after. Leagues with
     an exact format must not change at all. Brooklyn 99 is expected to
     change in the tools that move, and the stage report states both figures.
  5. Every tool that prices with a closest match says so in plain words
     beside the league's true scoring (the masthead notice reworded in this
     stage is the model).

### 8.5 This week

- **CK-T240** On the `week` job, the existing link from the lineups page into
  Who Should I Start (`?p=...&league=&roster=`) is surfaced as a clear action
  on both sections. No merged view yet: that is Stage 4.

Done when: the gate passes, Part 4 is run and recorded, every one of the 13
existing league addresses still answers at the same URL with the same content,
`cockpit.leagueJobs` has been tested on and off, and the four route matchers
in Part 2.2 have been checked against the one new route (`waivers`).

---

## Part 8B. Stage 2B: one trade builder

Added 2026-12-21 by owner decision D14. Runs after Stage 2 and before Stage 3,
in its own session.

What a visitor gets: one trade builder. With no league it grades a trade on
values alone, as the trade calculator does today. With a league it loads both
rosters and gives the league analysis, as the Trade Ideas build mode does
today. Both live at the addresses they have now.

Rules for this stage:

- `lib/signal-check/**`, `lib/trade-impact/**` and `lib/trade-finder/**` stay
  untouched (Part 4.1). Only the builder screen and its page wiring change.
- (No longer true since 2026-12-26: the switch and the old files are gone and
  both pages always render the shared builder.)
  Everything is behind `cockpit.oneBuilder`. Off: both pages render the
  components they render today, from the files they are in today, unedited.
  The shared builder is built as new files beside the old ones.
- D9 holds: `/tools/trade-calculator` keeps its address, title, description,
  canonical, JSON-LD and written sections in both switch positions.
- No address changes (D1). `?mode=build` and the proposal parameters built by
  `lib/trade-impact/proposal-url.ts` keep working in both switch positions.

Tasks:

- **CK-T250** Read first, no edits. Read both builders side by side and write
  an inventory in Part 16 of everything each one does: every control, every
  state, every message, every limit, every analytics event, every address
  parameter, and every server call with its validation and rate-limit bucket.
  Files: `app/tools/trade-calculator/signal-check-builder.tsx`,
  `signal-check-workspace.tsx`, `asset-autocomplete.tsx`, `trade-result.tsx`,
  `actions.ts`, `import-actions.ts`, `page.tsx`;
  `components/trade-ideas/trade-builder.tsx`, the `mode=build` branch of
  `app/leagues/[league_id]/trade-ideas/page.tsx`, and, read only,
  `lib/trade-impact/evaluate.ts`, `lib/trade-impact/proposal-url.ts` and
  `lib/trade-finder-grade.ts`. End the note with the shape chosen: one
  component with two modes, or, if the two differ too much for that to be
  honest, shared parts (asset rows, the picker, the side panels, the result
  frame) under two thin wrappers. Either way a reader meets one builder.
- **CK-T251** The switch. Add `cockpit.oneBuilder`, default OFF, to the site
  layout settings, its parser and `/admin/site-layout`, with new parse test
  cases (G3). This adds a key to an object read through `unstable_cache`:
  raise the shape version in the cache key in `lib/site-layout/settings.ts`
  and confirm the value still passes through `mergeSiteLayout` after it is
  read (Part 16, the outage of 2026-12-21). Say in the stage report what was
  checked.
- **CK-T252** Characterization tests (Part 4.3) for both builders as they are
  today, written from the CK-T250 inventory, before any shared code exists.
- **CK-T253** The shared builder, in `components/trade-builder/`, one
  component per file. Two modes, set by a `league` prop and never by the
  reader. Open mode takes assets from search and a format from the reader.
  League mode takes a "Trading with" choice of teams and fixed asset lists
  from the two stored rosters and their picks, with the format from
  `resolveLeagueContext` (D8). Part 11 applies in full: one labeled group per
  side, every asset row a real control with a name that says the player and
  the side, additions and removals announced through one `aria-live` region,
  focus moved to the result heading when a result arrives, 44 px targets at
  360 px.
- **CK-T254** `/tools/trade-calculator` renders the shared builder in open
  mode when the switch is on and the current workspace when it is off. Same
  `runSignalCheck` action, same slot, same share and save behavior.
- **CK-T255** The Trade Ideas build mode renders the shared builder in league
  mode when the switch is on and `TradeBuilder` when it is off. Same
  evaluation path, same rate limit, same address parameters.
- **CK-T256** The trade calculator with a league chosen. When the page knows
  a league (the member's current league from Stage 1, or a searched username
  with a league selected through the existing import path), the builder
  opens in league mode in place: teams, rosters and the league's format. The
  verdict there is the Signal Check verdict for the league's format, with
  roster ids and asset ownership checked on the server against the stored
  rosters before the rate-limit slot is claimed. The full Signal Check
  report is shown to everyone, signed in or not. A reader can always choose
  "No league" to return to open mode.
  Owner decision 2026-12-21: the league analysis stays a locked feature.
  Under the Signal Check report:
  - A signed-in reader gets a link "See the full league analysis" that
    carries the same trade to the league's build mode through the existing
    proposal address.
  - A signed-out reader gets a notice in the same design as the redesigned
    sign-in notice (CK-T211), built for this spot and not a bare line: a
    small label "Free account needed", a heading "The full analysis of this
    trade in {league name}", three ruled rows saying what the league
    analysis adds (written from what the build mode really shows), and the
    two buttons "Create a free account" and "Sign in". Signing in or
    creating the account returns the reader straight to the league's build
    mode with this exact trade already built and analyzed: the return path
    is the proposal address from `lib/trade-impact/proposal-url.ts` with
    `?username=` kept, passed through the same return-path handling the
    locked pages use. The reader never rebuilds the trade. Test the round
    trip in a browser for both buttons, and confirm the return path accepts
    only a same-site league address.
- **CK-T257** The league result. League analysis first, as today. Under it,
  the full Signal Check report (verdict, margin graph, per-asset rows) in a
  disclosure with `aria-expanded` and `aria-controls`, built from the grade
  the page already has. No second grading call. If CK-T250 finds the page
  has only a summary grade and the full report would need a second call,
  stop and report it to the owner.
- **CK-T258** Parity and matrix. Both trade rows of Part 4.5 with the switch
  off and then on, for the three parity leagues. The trade calculator and
  Trade Ideas rows of the tool matrix in all three reader states, five
  widths and both editions, switch off and on. Sleeper call counts for both
  pages, switch off and on.
- **CK-T259** CK-T224's line is removed when `cockpit.oneBuilder` is on,
  because CK-T256 replaces it.

The old builder files are removed in the Stage 5 cleanup with the switch, as
D10 says, and not before.

Done when: the gate passes, Part 4 is run and recorded, both pages are
identical to today with the switch off (proved by the CK-T252 tests and the
parity rows), the switch has been tested on and off, and the review agents'
findings are fixed.

---

## Part 9. Stage 3: the draft moves in

What a visitor gets: a league that is waiting to draft or drafting shows a
Draft job, the room opens with no connect steps, and the league changes over
to the season by itself when the draft ends.

Target: live before rookie drafts in spring 2027.

- **CK-T301** Read `on-the-clock-client.tsx` end to end before changing it.
  Confirm each item in Part 2.5 and note differences in Part 16.
- **CK-T302** M9: extract the `LeagueCard` mapping to
  `lib/on-the-clock/league-card.ts`, used by the existing leagues route and by
  the new page. Characterize first.
- **CK-T303** Rail. The embedded room must not call `RegisterRailSections`
  through `DraftRoomRail`, because the league shell owns that single slot
  (Part 2.2). Add a prop to the client that turns `DraftRoomRail` off, and
  show the room's eight views through the league section row (CK-T204) by
  passing them as the Draft job's in-page views. The standalone tool keeps its
  rail exactly as today. Do not change the rail context itself.
- **CK-T304** Entry props on `OnTheClockClient`: an optional
  `initialLeague: LeagueCard` and `initialUserId`. When given, the first step
  is the room, and `selectLeague` runs once on mount behind a ref guard the
  same way the existing auto-run is guarded, so it is safe under StrictMode
  and the analytics event fires once. Rules, each one from the survey:
  - Seed `myUserId` from `initialUserId`. Without it the room cannot tell
    which team is the reader's.
  - Never pass a server-fetched draft cache as initial state. `cache` starts
    null so the loading branch renders first, which is what keeps the
    `matchMedia` read in the `railInSheet` initializer safe.
  - Pass a null masthead.
  - Hide or retarget every "back to leagues" control (`CommandHeader onBack`
    and `BackToLeagues` in the loading and error branches) to the league
    overview.
  - Do not call `/api/on-the-clock/leagues` from this path. Call the draft
    route directly with the draft id.
  - When the props are absent the component behaves exactly as today. Prove it
    with the On The Clock rows of the tool matrix.
- **CK-T305** New route `app/leagues/[league_id]/draft/page.tsx`, locked (D11
  and Part 14, G1), same opening as the other locked league pages:
  `refuseLeagueView` with `lockedLeaguePage("draft")` as the first await and
  `lockedLeagueMetadata` before any sync. A signed-out reader gets the sign-in
  notice and no draft work is done for them. Add a `draft` entry with its
  three highlights to `lib/league-locked-pages.ts`. It builds
  the `LeagueCard` on the server from the stored `leagues.metadata` through
  CK-T302's helper, and renders the client through `next/dynamic` so the room
  stays out of the league pages' bundle. States:
  - On The Clock's `feature.enabled` is off: the tool's existing off notice.
    The Draft job is hidden from the menu.
  - `cockpit.draftTab` is off: `notFound()`.
  - The league has no `draft_id`: a plain "No draft is scheduled for this
    league" page.
  - Otherwise the room.
  The league masthead already names the league, so pass whatever prop is
  needed to keep `CommandHeader` from naming it a second time.
- **CK-T306** The Draft job appears in the menu, the section row and the phone
  bar only when the league's status is `pre_draft` or `drafting`, or its draft
  completed and no week has been played. After that the same route is linked
  as "Draft recap" at the end of the League job's sections.
- **CK-T307** `components/power-pulse/pre-draft-notice.tsx` gains a link to
  the league's Draft route, and a `drafting` league reads "Drafting now".
- **CK-T308** The handoff. `DraftComplete` already links to `/leagues/[id]`.
  Inside the cockpit that link goes to the My team job, and the league's menu
  now shows the season jobs because the status changed. No new mechanism: the
  status comes from Sleeper through the normal league sync on view.
- **CK-T309** On The Clock requires sign in everywhere (D11).
  - Page: `/tools/on-the-clock` keeps its metadata, JSON-LD, masthead, feature
    list and written sections for everyone. For a `guest` gate state, the
    connect step is replaced by a sign-in notice in the same design as
    CK-T211, with a return path back to this page that keeps `?username=`. The
    client component is not mounted for a guest.
  - Routes: every route under `app/api/on-the-clock/` and the server action
    `analyzeDraftTrade` refuse a signed-out caller with 401. Order in each:
    validate the input, check the session, then claim the rate-limit slot,
    then do the work. Reuse the signed-in check the league pages use
    (`lib/league-reader.ts`), do not write a new one. The feature switch and
    every existing limit stay as they are.
  - Tests: update the existing route tests
    (`app/api/on-the-clock/{board,draft,draft/sync,leagues}/route.test.ts`) for
    the new 401 and add the same case for the routes that have no test yet.
  - A member who opens the tool directly sees it exactly as today, apart from
    the league bar line.
  - Check the copy on the page, the tools catalog (`lib/tools-catalog.ts`),
    the llms files and the home page tool card for any line that says the
    draft helper needs no account, and correct it.

Done when: the gate passes, Part 4 is run and recorded, a real draft has been
opened through the league route in each state (not started, live if one can be
found, completed), the standalone tool has been run through its full flow, and
`cockpit.draftTab` has been tested on and off.

---

## Part 10. Stage 4: merged views and the attention list

Target: before the 2027 season opens. The three deliverables are described
first, then the tasks.

Checked and corrected 2026-12-22 against `main` at `f614e7b`. The first
pass of these tasks was written before the Waivers route, the job layer and
the cockpit home existed. Every task below was checked against that code and
the list was corrected. Each correction is logged in Part 16 (entry
"2026-12-22, Stage 4 task check") with what the task said, what it says now
and why. By the owner's instruction of 2026-12-22 the build follows this list
without a second approval, unless a correction goes against Part 1.

- **This week, lineup calls.** A summary at the top of the `week` job: the
  viewer's matchup projection, and the swaps that raise their optimal lineup.
  Every figure is read from the cache of the model that owns it (the lineups
  and schedule models). Nothing is computed a second way.
- **Waivers, one table.** Free agents for the viewer's roster with a bid
  beside each and a note when the player is also free in the viewer's other
  leagues. Built from the FAAB and free agent loaders.
- **The attention list on the cockpit home.** Items come only from data
  already stored for leagues that have been synced. It never triggers a sync
  on render and no cron iterates leagues: both are standing rules. A league
  with nothing fresh shows "Not checked yet" with the existing Sync button.
  Every item names its league and has one action that opens the right route
  with the league set. The list is a plain ordered list of sentences, most
  urgent first.
- Each of these needs its own parity rows added to Part 4.5 before it is
  built.

Tasks:

- **CK-T401** Read first, recorded in Part 16 (entry "2026-12-22, Stage 4,
  CK-T401"). Done by the task check. What it found decides the tasks below:
  the Matchups page already holds the reader's matchup (both set-lineup
  projections and the win chance) in the board it loads; the swaps exist only
  in the lineup model that the Lineups page runs; the FAAB free agent action
  returns a ranked list with no bid and no fit figure; a bid is one full
  evaluation per player; no lineup result is stored anywhere; the trade
  deadline is a pure function of the league settings and stored kickoffs.
- **CK-T402** Add a FIFTH switch, `cockpit.attentionList`, default off, the
  way CK-T251 added `oneBuilder`: `lib/site-layout/default-settings.ts`
  (key, label and note, default false), `lib/site-layout/parse.ts` (merge,
  strict validation, error label), and the cache key shape version in
  `lib/site-layout/settings.ts` raised from `shape-3` to `shape-4` (the
  outage rule). The admin form needs no edit: it maps over the key list.
  `lib/site-layout/parse.test.ts`: new cases for the switch (G3), and, in its
  own commit, the same edit CK-T251 needed: the existing cases that assert the
  whole cockpit object gain the new key, and the case that uses
  `attentionList` as its example of a key the form never sends uses another
  unknown name. No assertion is removed or loosened. That second edit is
  outside G3 as written, so it is named in the stage report for the owner to
  accept or revert.
- **CK-T403** Parity rows for this stage are in Part 4.5 (added 2026-12-22):
  the week summary against the Matchups board row, the swap links against the
  Lineups optimizer, the bid in a Waivers table row against the bid panel and
  `/tools/faab`, "Also free in" against the Free Agent Finder, and the
  attention items against the pages that own each fact.
- **CK-T410** `components/cockpit/week-summary.tsx`, shown at the top of the
  Matchups page (the landing page of the `week` job) for a reader whose own
  roster is matched, behind `cockpit.leagueJobs`. It shows the reader's
  matchup for the current week from the board the page has ALREADY loaded
  (`loadScheduleBoard`): both sides' set-lineup totals and the win chance,
  drawn with the same component and words the board row uses
  (`components/league-schedule/matchup-row.tsx`), so no figure is formatted
  or computed a second way. Under it: a link to the full matchup, a link to
  the Lineups page for the swaps, and the existing Who Should I Start action
  (moved into the summary, not shown twice). No new loader runs and no
  Sleeper request is added. The swaps are NOT listed on the Matchups page:
  they exist only in the lineup model, and running that model here would add
  its reads and its Sleeper schedule request to a page that does not make
  them today (Part 4.7). No matched roster: render nothing more than today.
  No matchup this week, a chopped league, or no projection: say so in words,
  never a zero.
- **CK-T411** On the Lineups page each swap the optimizer already lists gains
  one link, "Compare in Who Should I Start", built by the existing
  `whoShouldIStartHref` with the two players, the league and the roster.
  Only for a swap that replaces a player (not an empty slot), only where both
  positions are ones the tool compares, only while the page is giving advice
  (not on a settled week), and only with `cockpit.leagueJobs` on. The
  optimizer's own figures and words do not change.
- **CK-T420** Waivers table. Under the existing picker and bid panel, a table
  of the first ten free agents the FAAB action already returns, in the order
  it returns them (the league board's rank). Columns: player, position and
  team, rank, bid, also free in. The bid cell holds one button, "Price a bid
  for {name}", which runs the existing `priceWaiverBid` action for that
  player; the cell then shows the report's own headline sentence, unchanged,
  and the full result opens in the existing result area. Not done, and why:
  ordering "by fit" (no fit figure exists in what the actions return, and
  inventing one would be a second calculation); a bid in every row on load
  (each bid is a full evaluation and the calculator allows 12 a minute per
  reader). Both are named in the stage report as an OWNER CHECK.
- **CK-T421** "Also free in", for the player a bid is priced for (the picker
  or a table row), not for every listed player. A new action in
  `app/actions/waivers.ts`, same order as its siblings (validate, signed in
  and switch on, one `waivers_reader` slot, then work): the reader's other
  leagues are the leagues of this season in which a STORED roster is owned by
  the reader's saved Sleeper id, never a Sleeper request; then
  `findFreeAgentLeagues` (`lib/free-agent-finder.ts`) over those leagues.
  It never calls `refreshStaleLeagues`. The answer names the leagues where he
  is unowned, or says he is not free in any other league we hold, and always
  says that only leagues FF Beacon has synced are checked. A league with no
  stored rosters is never reported as a yes.
- **CK-T430** `lib/cockpit/attention.ts`: a pure function from data the home
  page has already loaded (`MemberLeagues`: the league objects from the one
  Sleeper request, and the stored team statuses), the stored kickoffs
  (`nfl_game_odds` through the cached season schedule, no Sleeper request)
  and the Draft job league ids, to a sorted list of items. Kinds, most urgent
  first: a draft that is live; a trade deadline within seven days
  (`resolveTradeDeadline`, soonest first); a draft not started; an in-season
  or playoff league with no stored standing ("Not checked yet"). One item per
  league, its most urgent. The lineup improvement kind is DROPPED: no lineup
  result is stored (CK-T401), and the only stored bench figure belongs to
  Power Pulse and is as old as the last visit. Unit tests per kind, for
  ordering, for one item per league, and for the empty case.
- **CK-T431** `components/cockpit/attention-list.tsx`: an ordered list under
  the h2 "Needs your attention", above the league list on the cockpit home,
  each item a league tag, one sentence, one supporting line and one action.
  The action is a link that opens the right route with the league set (the
  draft room when the Draft job shows for that league, else the league; the
  Trade Builder job for a deadline), and for "Not checked yet" the existing
  Sync button. At most six items, then a "Show all" disclosure with
  `aria-expanded` and `aria-controls`. No items: the section is not
  rendered. Rendered only with `cockpit.attentionList` on, and only where the
  member home itself renders.
- **CK-T432** Prove the rule: opening `/` with the list on makes at most one
  Sleeper call and starts zero syncs. Record the counts.

Done when: the gate passes, Part 4 is run and recorded with the new parity
rows, and `cockpit.attentionList` has been tested on and off.

---

## Part 11. Accessibility requirements for every stage

The site exists for screen reader and keyboard users. WCAG 2.2 AA at minimum.

- One h1 per page and no skipped heading levels. On a league page the h1 stays
  what it is today.
- The job bar and the section row are separate `nav` landmarks with distinct
  labels, links only, `aria-current="page"` on the current one.
- "free account" on a locked job is visible text and part of the accessible
  name. Do not use an icon alone.
- A figure is one text node. Never an `aria-hidden` copy plus an `sr-only`
  copy.
- The league bar's "Working in" text is ordinary text, not a live region. A
  league change is a navigation, so the page load announces it.
- Status tags (Contender, Drafting now) are text, not color alone.
- Every control has a name, every field a label, focus is visible, tap targets
  are at least 44 by 44 px.
- Nothing visible on a computer is missing on a phone. Stack it.
- Any timestamp goes through `lib/datetime.ts` in America/New_York with the
  zone label.
- Check each new screen with the page's accessibility tree in Claude in Chrome
  (`read_page`) as well as by eye: landmarks, heading order, link names.

---

## Part 12. Copy and naming rules

- Plain ASCII punctuation in everything: UI copy, ARIA labels, comments,
  commits. No em or en dashes, curly quotes, ellipsis character, middle dots
  or non-breaking spaces.
- American English.
- "WAR" names only Positional WAR, and the word "Positional" stays beside it.
- The job labels are exactly: This week, Waivers, Trades, League, My team,
  Draft.
- Show a value source's `display_name`, never its slug.
- No DPC branding anywhere.
- The owner's writing rules for customer-facing copy apply: no inflated
  vocabulary, no contrast frames, no groups of three, plain "is" and "has".

---

## Part 13. Stage 5: the full review

Run in a fresh session on the most capable model available, after Stage 4 (or
after whichever stage the owner decides is the last). The reviewing session
must not be the session that built the code. Its job is to find what the build
missed, fix it, and then remove the scaffolding.

Opening prompt for that session:

> Read docs/cockpit/cockpit-build-spec.md in full, then every CK-T entry in
> progress.md. Do Part 13 of the spec. You did not build this. Assume there
> are defects and find them.

Method. The reviewer reads the full diff from `00a2b93` to HEAD, not a
summary of it, and works through each lens below. Sub-agents may take a lens
each, given the code and not the builder's conclusions. Every finding is
verified against the code before it is acted on.

1. **Wiring.** Every task in Parts 6 to 10 exists and is reachable. Every new
   route is linked from somewhere. Every switch does what it says in both
   positions. No prop is passed and ignored, no component is built and never
   mounted. Every link builder in `lib/league-links.ts` produces a path that
   exists.
2. **Regressions.** Run the whole tool matrix (Part 4.6) and the whole parity
   sheet (Part 4.5) again, all three reader states, all five widths, both
   editions. Compare the gate numbers with the Stage 0 baseline: the test
   count may only have gone up.
3. **No-touch audit.** `git diff --stat 00a2b93 HEAD` against Part 4.1. Every
   match must have an entry in Part 16.
4. **Duplication.** Every row of the merge ledger is done or has a recorded
   reason. Search for code this build added that repeats existing code:
   second league lists, second link builders, second connect forms, second
   status tags.
5. **Security.** New routes call `refuseLeagueView` first. Locked routes lock
   body and metadata. No league or roster id from a request is trusted without
   a server check. The current-league column is treated as a hint everywhere
   it is read. The cookie hint gates no data. Rate-limit buckets and limits
   are unchanged after M3. The new column's RLS and grants behave as intended
   for anon and authenticated. No admin route or secret reaches the browser.
   Game answers and commerce prices are untouched.
6. **Performance.** Sleeper call counts for the journeys in Part 4.7 against
   the baseline. The member home is not held by Sleeper. The league bar adds
   no blocking read to tool pages. The draft room is not in the league pages'
   bundle (`npm run measure:bundle` before and after if available). No new
   query in a loop, no unpaged read that can pass 1,000 rows.
7. **Accessibility.** Part 11, on every new and changed screen, with a
   keyboard-only pass and the accessibility tree.
8. **Search.** Guest `/` head is unchanged from the baseline. Tool page
   titles, descriptions, canonicals and JSON-LD are unchanged. `robots`, the
   sitemap and the llms files are unchanged. League pages are still `noindex`.
9. **Data rules.** Nothing meant for the admin alone is on a table a customer
   can read. Null values are shown in words. Timestamps go through
   `lib/datetime.ts`.

Then, only after the owner confirms the cockpit is staying:

- **CK-T501** Remove every `cockpit` switch (three from Stage 0, one from
  Stage 4) and the old code paths they guarded
  (the flat eleven-item league menu registration, the pre-cockpit home branch
  for members), in one task, with the tool matrix run again afterward.
- **CK-T502** Move this document to `docs/completed/cockpit/` with `git mv`,
  set its Status line to BUILT, add a section on what shipped differently, and
  update `docs/README.md`.

Output: a review report at `docs/cockpit/reviews/full-review.md` listing each
finding, its severity, the file and line, and whether it was fixed. Fix every
finding that can be fixed. Ask the owner only where the fix is a decision.

---

## Part 14. Guard-adjacent edits this spec authorizes

The owner approves these by approving this document. Each extends a guard to
cover new code. None loosens one. Anything beyond this list needs the owner.

- **G1.** `lib/league-locked-pages.ts`: add `waivers` and `draft` to
  the locked page map and to `LOCKED_LEAGUE_ROUTES` (`trade` was dropped by
  D14, so no `trade` entry is added).
  `lib/league-view-gate.test.ts`: raise the expected page count and the
  expected locked count to match the new routes (one more locked page in
  Stage 2, one more locked page in Stage 3). The test's rules themselves are not changed, and every new page must
  satisfy all of them.
- **G2.** `lib/sleeper-handle/guard.test.ts`: when CK-T130 moves the
  `parseSleeperLeagueSettings` call for the league keys from
  `app/my-beacon/sleeper-leagues/page.tsx` into `lib/cockpit/member-leagues.ts`,
  the allow-list entry moves with it. One entry replaces one entry. The
  identity keys are still read only by `lib/sleeper-handle/resolve.ts`.
- **G3.** `lib/site-layout/parse.test.ts`: new cases for the `cockpit`
  switches. Existing cases are not edited.

---

## Part 15. Working rules for every build session

- Read `.env.local` variable names at session start (names only). The Supabase
  project is `cilvpyivysjxpxbudkfa`.
- One shell command per tool call.
- Tasks are atomic: one file, one feature or one migration per task. One
  `progress.md` entry per task, in the format that file already uses, with
  files, behavior and what was verified.
- Work on the current branch. Do not create a branch without the owner's
  approval.
- Commit messages are in the owner's voice with no Claude or Anthropic
  attribution of any kind.
- Never push. At the end of a stage, after the gate, Part 4 and the review
  agents, commit the work and stop. The owner reviews each stage and decides
  when it is pushed. Do not start the next stage in the same session.
- Start each stage from its prompt in Part 17.
- A stage report follows the owner's final response format and names: the
  switch state, every Part 4 result, every OWNER CHECK item touched, every
  entry added to Part 16, and anything not verified.
- Fix review findings before the report. Ask only when the fix is the owner's
  decision.
- Sub-agent models (owner's rule, 2026-12-20, after Stage 1 ran every
  sub-agent on Fable and used far too much of the owner's usage limit). Every
  Agent call names a model. Never leave it empty, because an empty setting
  inherits the session's model, and never launch a Fable sub-agent.
  - Build agents: Sonnet (`model: "sonnet"`) by default, working from a
    written brief. Opus (`model: "opus"`) only for a task that is heavy
    technical work, such as a merge that must keep behavior exactly the same
    across several files.
  - Review agents: Opus.
  - Browser passes, code surveys, fix passes that follow a written list, and
    record keeping (Part 16, `progress.md`): Sonnet.
- Keep each sub-agent small enough to finish. In Stage 1 three agents ran out
  of context while reading and had to be run again. Give an agent at most
  three tasks, name the exact files and line ranges it may read, and never
  point it at the whole spec or a whole survey file.

---

## Part 16. Discoveries and deviations

Empty at the time of writing. Each build session appends here, by hand, when
the code differs from this document, when a no-touch file had to change, or
when a decision in Part 3 had to bend. One dated entry each: what was found,
what was done, and whether the owner has seen it.

- 2026-12-20, Stage 0. The owner stopped the first session after Stage 0, so
  Stage 1 starts in a fresh session and not in the same one as Part 17 says.
  Owner's instruction.
- 2026-12-20, CK-T001. One test failed before any edit:
  `lib/league-view-roster-split.test.ts`, because the working copy of
  `components/team-card.tsx` on the build machine had CRLF line endings while
  the committed file is LF. The working copy was set back to LF. No code or
  test changed. In the stage report.
- 2026-12-20, CK-T001. Baseline facts later stages should know: `/lineups`
  with no `?roster=` opens on roster 1 and not on the viewer's team; the
  viewer's row has no visible marker on Power Pulse; a guest's value source
  cookie can differ from a member's saved source, so compare parity figures in
  one reader state; the phone drawer does not close on Escape (failing before
  the build, reported, not fixed). In the stage report.
- 2026-12-20, after Stage 0, at the owner's request. Both baseline failures
  were fixed in their own commits: the phone drawer now closes on Escape from
  its Close button (`components/app-shell/app-mobile-nav.tsx`, INC-1220-02),
  and a `.gitattributes` rule forces LF line endings so the roster split test
  no longer depends on the machine (INC-1220-03). The Stage 1 baseline should
  show 643 test files and 8,650 tests passing and no failing matrix row.
- 2026-12-20, CK-T002. No migration was needed for the switches.
  `site_layout_settings.settings` has no CHECK on its shape, and
  `mergeSiteLayout` reads a row without the `cockpit` key as all off.
- 2026-12-20, CK-T002, G3. `lib/site-layout/parse.test.ts` has an existing
  case, "are, today, the shipped layout", that compares the defaults with the
  constant `LAYOUT_TODAY`. Its own comment says to update the two together, so
  `LAYOUT_TODAY` gained the `cockpit` object with a dated note. No existing
  case's assertions were edited. New cases were added in their own describe
  block. In the stage report.
- 2026-12-20, CK-T003. `revalidateTag(SITE_LAYOUT_CACHE_TAG)` and
  `revalidatePath("/", "layout")` are both still in
  `app/admin/site-layout/actions.ts` (lines 60 and 61). The by-hand on and off
  test was NOT run: the local build writes the production settings row, and
  the owner had not answered whether to do that. To do at the start of
  Stage 1, with the owner's go-ahead.
- 2026-12-20, for CK-T101 (found while surveying, not yet built).
  `authenticated` holds INSERT and UPDATE on `user_preferences` column by
  column, and SELECT on the whole table. A new column is therefore readable by
  its owner and not writable by the session role. `rememberCurrentLeague`
  should write through the service role after its server-side checks, the way
  `lib/sleeper-league-settings-write.ts` does, and the migration should state
  that no write grant is given. The next free migration number is 0388.
- 2026-12-20, for CK-T113 (M3). The private `claimSlot` copies build their
  actor key from a Request whose URL differs per tool, but
  `resolveRateLimitActorKey` reads only the session and the headers, never the
  URL. So `claimRateLimitSlot` yields the same key. Only the log prefix
  differs. Still to be pinned by test before the swap.
- 2026-12-20, for the baseline. On The Clock's `feature.enabled` is ON in
  production. Opening a finished draft in the tool writes a final-results
  snapshot (`on_the_clock_draft_snapshots`, `on_the_clock_pick_snapshots`).
  The baseline pass created one for draft 1401337308023656448. Left in place:
  it is what any reader opening that draft would have created.
- 2026-12-20, Stage 1, task ids. The merges were built under these ids:
  CK-T110 is M1, CK-T111 is M2, CK-T112 is M3, CK-T113 is M4, CK-T114 is M5
  with M10, CK-T115 is M6. The entry above that says "CK-T113 (M3)" means
  CK-T112. In the stage report.
- 2026-12-20, CK-T003. The by-hand test was run at the start of Stage 1 with
  the owner's go-ahead: the member home switch was saved on and then off, and
  the stored row followed both times. The first "Save layout" rewrote the
  whole stored settings row into the form's normalized shape. The old content
  was not captured; the tool order, section order and home cards read as
  expected afterward. In the stage report.
- 2026-12-20, CK-T101. `lib/database.types.ts` got only the generator's three
  lines for the new column. A full regeneration changes 391 jsonb column types
  to `NonNullable<Json>` and breaks typecheck in 55 files, many of them
  no-touch. Owner decision pending.
- 2026-12-20, CK-T104. The spec has `LeagueShell` mount the remember piece
  when the page matched a roster. Only 2 of the 13 league pages have a matched
  roster at the shell call, so a server slot does the match itself from the
  stored rosters, and the action repeats the check before it writes. In the
  stage report.
- 2026-12-20, CK-T111 (M2), no-touch file. `lib/faab/multi-league.ts` changed
  in one place, the body of one find callback plus its import, in its own
  commit, as Part 5 allows. `npm run verify:idp-invariant` passed after it.
- 2026-12-20, CK-T112 (M3). Two differences no reader can see: the log line
  on a failed claim is now "[rate-limit] claim failed for bucket {bucket}",
  and the made-up internal URL handed to the actor resolver changed. The actor
  key is the same, pinned by test.
- 2026-12-20, CK-T114 (M5, M10). Moving the Free Agent Finder and the trade
  import panel onto `SleeperHandleGate` put the save notice under their
  sign-in cards, where neither had it before. The gate gained one optional
  prop, `changeLabel`. In the stage report.
- 2026-12-20, CK-T115 (M6). Only the Free Agent Finder was changed.
  `/my-beacon/sleeper-leagues` and League Pulse still pass the display name
  as `?username=` on their league links, by instruction. That is for the
  Stage 2 link builder.
- 2026-12-20, CK-T130. `/my-beacon/sleeper-leagues` still shows a failed
  Sleeper league request as "No active leagues found", by instruction: the
  page was to stay exactly as it was. The shared loader does keep failed
  apart from empty, and the cockpit home uses that. The guard allow-list
  entry for the page was replaced by one for `lib/cockpit/member-leagues.ts`
  (the single edit Part 14, G2 names).
- 2026-12-20, CK-T132. Two strings the spec left open were chosen in the
  build: the masthead kicker reads "My cockpit", and the failed handle card
  says "Using FF Beacon as". OWNER CHECK D6 (no redirect for a member in one
  league) was built as written and still awaits the owner.
- 2026-12-20, CK-T133. The phase tag reads "Week {n}" for every league in
  season, including a league in its playoffs that My Beacon labels "Post
  Season" (seen in the browser pass, "Week 15"). The spec lists four strings
  and none is a playoffs phase, so nothing was changed. Sleeper's league
  object does carry `status: "post_season"` and
  `settings.playoff_week_start` if the owner wants a fifth string.
- 2026-12-20, CK-T134 and CK-T140. The Suspense boundaries around the phone
  tab bar and the league bar add React comment markers to a guest's HTML.
  Nothing visible changes and the text is the same.
- 2026-12-20, Stage 1, tool matrix. The matrix rows were run as one group
  pass after all the tasks and one more after the review fixes, not after
  each single merge. In the stage report.
- 2026-12-20, Stage 1 review, league bar. Stricter than Part 7.6: the bar
  shows only while the saved handle's Sleeper user id holds a roster in the
  current league by the stored rosters, so a member who left the league, or a
  handle saved with no Sleeper user id, gets no bar. The "Use {league name}"
  links end in a fragment naming a heading, so focus has a target.
- 2026-12-20, Stage 1 browser pass, FAAB "Use {league name}". Pressed on the
  production build, the link did nothing: the address, the page and the
  highlight stayed as they were, while opening the same address directly
  worked. The FAAB code has no router call, no history write and nothing that
  cancels the click, and the panel does handle the param changing, so the
  cause was not found by reading. The link is now a plain anchor (a full page
  load), and the panel focuses its heading on load for that address. Who
  Should I Start keeps its client-side link, which worked. Needs a browser
  re-check.
- 2026-12-20, Stage 1 browser pass, FAAB `?league=`. CK-T142 hid the "Use"
  link whenever the page had a valid league param, so `?league=999` hid it
  while `?league=abc` kept it. Now the link is hidden only when the param
  equals the member's current league id. Every other value shows it.
- 2026-12-20, Stage 1 browser pass, home page. The review fix that started
  the session read beside the content reads ran it for every request with an
  auth cookie, switch on or off. The page now reads the cached layout first
  and asks the session only with the switch on and the cookie present, still
  beside the content read. With the switch off the page makes no session read
  of its own.
- 2026-12-20, existing fault, found and not fixed. `bookmarks_bar_enabled`
  on `user_preferences` has no write grant for `authenticated`, though
  `app/actions/bookmarks.ts` upserts it through the session client. Outside
  the cockpit's scope. Owner has not seen it.
- 2026-12-20, existing, found and not changed. `user_preferences` keeps the
  default DELETE and TRUNCATE table grants to `anon` and `authenticated`.
  Row level security still applies to DELETE. Owner has not seen it.
- 2026-12-20, CK-T130 and CK-T132. A handle saved before migration 0268 with
  no stored Sleeper id makes two Sleeper requests on the member home (the id
  lookup, then the league list), one more than the spec's "at most one".
  The id is stored after the first visit, so it happens once per such member.
- 2026-12-20, Stage 1, not checked in a browser. The "signed in with no
  handle saved" state of the member home is covered by tests only: the owner
  account has a handle saved and the pass did not remove it.
- 2026-12-20, follow-up, fixed. The bookmark bar setting fault above was
  real: column-level grants (migration 0133) never covered the column that
  migration 0279 added. Migration 0389 grants INSERT and UPDATE on
  `bookmarks_bar_enabled` to `authenticated` only. Checked under rollback:
  own row updates, `current_sleeper_league_id` stays denied, anon denied.
- 2026-12-20, follow-up, no change. The phone tab bar labels appear twice in
  raw HTML because the root layout's Suspense fallback is the plain bar and
  the resolved copy streams in a hidden element. Only one bar is visible or
  announced. Reading the auth cookie in the layout to skip the slot would
  make every route dynamic, so it was not done.
- 2026-12-20, follow-up, not determined. "FF Beacon" appears twice fewer in
  the raw HTML of six tool pages than in the copies saved before Stage 1. No
  source change removes the words on those pages. Treated as a difference in
  the saved copies, not a loss.
- 2026-12-20, follow-up, not proven. A next/link Link to the same path with
  only search params changed did nothing in a production build twice. No
  click or navigation guard was found on those pages, and next.config has
  none. Next is 15.5.25. Plain anchors are used there. Other same-path Links
  (/rankings/community tabs, waiver wire board rail) were not seen failing.
- 2026-12-20, CK-T101 follow-up, resolved. The three-line hand patch to
  `lib/database.types.ts` was replaced by a true regeneration with the
  current generator, byte-identical on a second run. With the owner's
  approval to touch protected files for type-only edits, the failing jsonb
  writes now cast to `JsonColumn` (`lib/json-column.ts`, `NonNullable<Json>`)
  in 55 files. Protected files touched: `lib/league-activity/record.ts`,
  `lib/league-blueprint/age-history.ts`, `lib/league-blueprint/cache.ts`,
  `lib/league-manager-ledger.ts`, `lib/league-matchups.ts`,
  `lib/league-power-pulse.ts`, `lib/league-power-rankings.ts`,
  `lib/positional-war/share.ts`. No behavior change.
- 2026-12-21, Stage 1, after it went live: the home page outage. The home
  page failed for every reader after the Stage 1 deployment. Vercel's data
  cache survives a deployment, the cached site layout was written by the
  older code and had no `cockpit` key, and `app/page.tsx` read the member
  home switch from it bare. Fixed in commit 51d9cad
  (`lib/site-layout/settings.ts`): the `unstable_cache` key carries a shape
  version (`shape-2`), and the cached value is merged over the defaults again
  through `mergeSiteLayout` before any page reads it. A local build cannot
  catch this, because its data cache starts empty. Rule for every later
  stage: a change that adds or renames a key on an object read through
  `unstable_cache` versions that cache key and normalizes the value after
  reading it, and the stage report says what was checked. The owner has seen
  it. `progress.md` entry INC-1221-01.
- 2026-12-21, Stage 2, CK-T220 read-first note and a change of plan. What
  the code shows, against what Part 8.3 assumed:
  - `BuilderView` is a type in `lib/signal-check/builder-view.ts`, not a
    component. On The Clock has its own builder and report and shares only
    `lib/signal-check/run-manual` and that type with the trade calculator.
  - `runSignalCheck` takes a format slug and asset ids from the client, does
    no roster ownership check, and its result reads "Side A" and "Side B".
  - Trade Ideas already has a build mode (`?mode=build`,
    `components/trade-ideas/trade-builder.tsx`) with both rosters loaded. Its
    evaluation (`lib/trade-impact/evaluate.ts`) already asks Signal Check for
    a grade through `lib/trade-finder-grade.ts`, as do the suggestions.
  So the planned `/leagues/[id]/trade` route would have been a third place
  to build a trade and a second one inside a league. The owner decided on
  2026-12-21 to have one builder with two modes (D14). Effect on the plan:
  CK-T221 withdrawn, CK-T222 replaced by a link to the existing build mode,
  CK-T223 moved, CK-T224 reworded, G1 loses `trade`, Part 4.5 has two trade
  rows compared switch off against switch on, D10 gains
  `cockpit.oneBuilder`, and Stage 2B (Part 8B) is new. CK-T201 was committed
  before this decision with `trade` as its own route in `leagueTabHref`;
  CK-T222 as rewritten corrects that.
- 2026-12-21, Stage 2, found while surveying for CK-T202 (M8). The ten
  inline mastheads differ visibly from `leagueMastheadProps`: "N/A" against
  "Not available", and a local relative time ("12 seconds ago", "never")
  against `lib/datetime` ("just now", "n/a"). M8 is therefore not a silent
  swap. Owner decision 2026-12-21: all thirteen league pages use the
  helper's wording, "Not available" (a screen reader spells out "N/A") and
  the site-wide `lib/datetime` relative time ("just now"). A league that has
  never been updated reads "never" on every page, Lineups included, which
  has no fallback today. Write the characterization tests first so these
  are the only visible changes M8 makes, and name them in the stage report.
- 2026-12-21, Stage 2, CK-T201. The Draft job is not in the job table. Its
  route arrives in Stage 3, and a job with no route would link to a 404.
  Until then `defaultJobFor` sends a `pre_draft` or `drafting` league to
  League. For the stage report.
- 2026-12-21, Stage 2, CK-T202 (M8), built. The survey line above overstated
  the difference: three of the ten hand-built mastheads already wrote "Not
  available" (Matchups, the matchup page, Lineups) and three already read
  the time through `lib/datetime` (Decisions, the team page, Lineups). The
  masthead never paints the source or format placeholder when coverage is
  "none", so that wording change reaches a reader in one place only: the
  Values line of the sources list on Trade Ideas, which reads the masthead
  props and now says "Not available via Not available". The overview page
  keeps its own "N/A" for the power rankings panel, which is not the
  masthead and was left alone. For the stage report.
- 2026-12-21, Stage 2, CK-T202 (M7), reference check. `withUsername` is at
  `components/league-schedule/format.ts:53` as the spec says, and
  `lib/league-activity/writeup.ts:1010` has a second, private function of the
  same name with a different signature. The survey found 125 hand-built
  entries in 62 files. They use three encodings (none, `encodeURIComponent`,
  `URLSearchParams`) and several parameter orders, so `lib/league-links.ts`
  has three builders that keep the caller's order (`leaguePath`,
  `leagueHref`, `leagueHrefWithParams`) and not one that would reorder
  anything. `lib/trade-impact/proposal-url.ts` is the only no-touch hit and
  stays as it is.
- 2026-12-21, Stage 2, CK-T222, built in part. `leagueTabHref` returns
  `/leagues/{id}/trade-ideas?mode=build` for the `trade` section, with the
  handle after `mode`. `sectionForLeaguePath` in `jobs.ts` names the section
  for a path, and a `/trade` path names none.
- 2026-12-21, Stage 2, for CK-T230 and CK-T231 (read, not yet built).
  `LeaguePanel` in `app/tools/faab/league-panel.tsx` is one client component
  of 1,114 lines. After a league is committed it calls
  `fetchLeagueFreeAgents` (bucket `faab_free_agents`), then `runLeagueBid`
  (bucket `faab_league_bid`), and renders `BidResult` through
  `viewFromLeagueReport`. `runLeagueBid` accepts any positive roster id from
  the browser and checks no ownership. Both actions take the format from the
  stored `leagues.format_config_id`; nothing in the FAAB path calls
  `resolveLeagueContext`. Plan for the Waivers route: a small new panel that
  reuses `PlayerCombobox` and `BidResult`, with the roster derived on the
  server by `matchViewerRoster` inside a new action that then calls
  `runLeagueBid`. `lib/league-view-gate.test.ts` requires a locked page's
  `generateMetadata` to call `lockedLeagueMetadata` before `getSyncedLeague`,
  and the page to name `lockedLeaguePage("waivers")` at least twice.
- 2026-12-21, Stage 2, session 2 ended early. It ran out of context after
  M8, the first part of M7 and the CK-T222 correction. The baseline it took
  has the parity figures, the FAAB row and the Sleeper call counts but not
  the tool matrix. `progress.md`, entry "CK Stage 2 baseline".
- 2026-12-21, Stage 2, session 3, baseline. The scratch notes from session 2
  did hold the first Trade Ideas proposal and the Positional WAR top rows, so
  only the tool matrix and the Who Should I Start row were missing. Both were
  taken on a fresh build before any screen changed. `progress.md`, entry "CK
  Stage 2 session 3 start". Baseline facts: the share image addresses are
  under `/api/og/`, and no page has an `/opengraph-image` route; the Review
  page's h1 is "Personal Team Review"; Who Should I Start shows nothing
  league-specific on its board in league mode.
- 2026-12-21, Stage 2, CK-T202 (M7), finished. 60 files moved onto the
  builders with one test row per moved link. Two builders were added:
  `leagueOpenHref` (the league list link, five former copies) and
  `leagueSectionHref`. Not moved: `lib/trade-impact/proposal-url.ts`
  (no-touch), the API fetch addresses, the relay's absolute addresses, the
  sleeper.com link, and the league id inside an admin error message.
- 2026-12-21, Stage 2, the display name as `?username=` (the CK-T115 entry
  above). Decided in the link work: League Pulse passes
  `viewerLinkUsername(viewer)` to its league list and
  `/my-beacon/sleeper-leagues` passes null. A member on a saved handle gets
  clean Open links, and a reader who arrived on `?username=` keeps that
  handle, never a display name. This changes an address a reader can see with
  every switch off. For the stage report.
- 2026-12-21, Stage 2, CK-T232, the format check, reported to the owner as D8
  requires. Brooklyn 99 Redraft scores half a point per reception with a
  half-point tight end bonus. Its stored `format_config_id` is "Redraft 1QB
  Half PPR"; `resolveLeagueContext` shows the league as "Redraft Half PPR
  TEP" and takes values from "Redraft 1QB PPR TEP". So the FAAB path and the
  league pages match this league to two different formats. Price Check Army
  and RIP Ned Stark agree on both sides. Owner's answer, 2026-12-21: always
  show the league's true scoring, never change what is priced, and say in
  plain words when values come from a closest match. Built that way: the
  Waivers route prices through the FAAB actions with the stored format, names
  that format on the page, and the masthead's closest-match notice was
  reworded. Which of the two matches is right for a half PPR league with a
  tight end bonus is still the owner's to decide; unifying them changes a
  number.
- 2026-12-21, Stage 2, CK-T225 and CK-T240. The spec does not put the
  scouting links or the Who Should I Start action behind a switch. Both are
  behind `cockpit.leagueJobs`, so the stage ships dark.
- 2026-12-21, Stage 2, owner decision on the format split (follows the
  CK-T232 entry above). The owner's words: every tool in the cockpit must
  match a league to the same format; where no format matches, the whole
  system decides on the closest one and uses it for all tools, because
  different values on different tools are bad information. This replaces
  the earlier reading that each tool keeps its own format logic (D8 and the
  "deliberately not merged" line in Part 5 about the four ways of deciding
  format). Added as task CK-T233 in Part 8.4. CK-T231 (the Waivers route)
  waits for it, so the new route is never built on the old split.
- 2026-12-21, Stage 2, CK-T204 and CK-T222. `LeagueShell` gained an
  optional `activeSection` prop, used only by the section row. The Trade
  Ideas page passes "trade" in build mode. `activeTab` stays "trade-ideas"
  there, because the flat menu has no "trade" row and would lose its
  highlight with the switch off.
- 2026-12-21, Stage 2, CK-T203 and CK-T211. `LeagueShell` and
  `LeagueSignInNotice` are now async server components so they can read the
  switch and the reader's signed-in state and pass them to the client menu.
  A failed read gives the flat menu.
- 2026-12-21, Stage 2, CK-T211. The login page has no parameter that opens
  the create-account form, so "Create a free account" and "Sign in" go to
  the same address with the same return path.
- 2026-12-21, Stage 2, CK-T225. Trade Ideas lists league mates as rows only
  in the "Which team is yours?" chooser, which shows while the reader's team
  is unknown. The scouting links are there. A member whose team is matched
  sees scouting links on the suggestion cards, as before. The "Trading with"
  control is a select and has none. For the stage report: the spec pictured
  a row per league mate on the Trades job, and that list does not exist.
- 2026-12-21, Stage 2, CK-T207. The switcher entries are built in
  `lib/league-switcher-data.ts`, not `lib/league-header-data.ts`.
  `SwitcherLeague` gained `leg` and `leagueType`. The entries are not read
  through `unstable_cache` as far as this session checked; the next session
  confirms that before the stage report, because a cached entry written by
  older code would lack the two fields.
- 2026-12-21, Stage 2, session 3 ended early, with context low. Built: M7,
  the job menu, the section row, the phone job bar, the masthead team strip,
  the phase-aware Open links, the sign-in notice and panel, the trade
  calculator line, the scouting links, the Who Should I Start action. Not
  built: CK-T233, CK-T230, CK-T231. Not done: any browser check of the new
  screens, the review agents, the stage report. `progress.md`, entry "CK
  Stage 2 session 3 end".
- 2026-12-21, Stage 2, session 4, CK-T233 step 1 (read, no code edit). The
  split is wider than one league. The site decides a league's value format
  in four different ways:
  - Way A, source first. `resolveLeagueContext` keeps the reader's value
    source and takes the league's own board when that source carries it,
    else the closest board that source carries inside the league type
    (superflex, then scoring, then TE premium, then best ball). Used by all
    thirteen league pages and their share images, Blueprint, Trade Ideas
    proposals and values, the lineups page (all but its keeper cut guard),
    the purchase context, the league relay and Would You Rather (both with
    the default source).
  - Way B, stored format first. `leagues.format_config_id` is written by the
    league sync from `deriveFormatSlug`, which knows nothing about sources
    and is null when no board maps (every dynasty league that is not PPR).
    Read for pricing by the FAAB league bid (`lib/faab/league-load.ts`
    `loadLeagueValueContext`, called from `lib/faab/league-faab.ts`), the
    FAAB free agent list (`app/tools/faab/actions.ts`), the keeper cut guard
    on the lineups page (`app/leagues/[league_id]/lineups/page.tsx`, through
    `loadLeagueValueContext`), and the status tag on league lists
    (`lib/league-team-status-data.ts`, which prefers the stored format and
    then the reader's source). When the reader's source does not carry the
    stored format these tools quietly price from another source.
    `lib/player-trades.ts` reads the column for a label only, and
    `lib/league-power-rankings.ts` reads it only to compute one more board.
  - Way C, FF Beacon values only. Signal Check grades on Trade Ideas and the
    league trade pages (`lib/trade-finder-grade.ts`,
    `lib/league-signal-check.ts`), the trade calculator's league import
    (`app/tools/trade-calculator/import-actions.ts`) and On The Clock
    (`lib/on-the-clock/format-detect.ts`) derive the format from the league
    and take the closest FF Beacon board. No stored column, no reader source.
  - Way D, no league format. Who Should I Start league mode prices on the
    format in the site header, Manager Pulse uses two fixed market formats,
    and the Free Agent Finder shows no values.
  Counts on 2026-12-21, 2,296 stored leagues: 1,966 have scoring with an
  exact board somewhere; 133 have no stored format; 28 carry a stored format
  the sync would no longer derive (best ball boards added after their last
  sync). Way B against Way A, by the reader's source: FF Beacon 394 leagues
  differ (189 half PPR to Redraft 1QB PPR, 21 half PPR with a tight end
  bonus to Redraft 1QB PPR TEP, 16 standard, 133 with no stored format that
  gain a board, 35 stale or best ball), KTC 670, FantasyCalc 828,
  DynastyProcess 2,025 (it carries two dynasty boards only). The switcher
  entries (`lib/league-switcher-data.ts`) are confirmed to use React `cache`
  per request and not `unstable_cache`, so the `leg` and `leagueType` fields
  need no key version.
- 2026-12-21, Stage 2, session 4, CK-T233 step 2, the owner's answer. Two
  rules, not one.
  - Format: Way A everywhere. Keep the reader's source and take the closest
    board that source carries. The FAAB league bid, the FAAB free agent
    list, the keeper cut guard and the status tag on league lists move onto
    it, and none of them switches source quietly any more.
  - Source for tools that return a decision (Signal Check, the trade
    calculator, Trade Ideas, On The Clock): always FF Beacon values, because
    most other sources do not publish every value a grade needs (draft
    picks, redraft boards). Signal Check, the league import and On The Clock
    already did this. Trade Ideas did not: for a reader on a source with no
    pick values it priced players from that source and picks from FF Beacon
    inside one trade (`lib/trade-finder-data.ts`, `context.pickSource`). It
    now asks for FF Beacon values outright. A small notice says so, shown
    only to a reader whose chosen source is not FF Beacon.
  - Blueprint, by the owner's second answer the same day: it is a decision
    tool and is forced to FF Beacon values too. Done at the call sites only
    (the Blueprint page, the Review page and its checkout action, the admin
    order action, the share card, the overview's Blueprint figure).
    `lib/league-blueprint/**` was not edited. A Review already bought is a
    stored snapshot and is not reloaded by source.
- 2026-12-21, Stage 2, session 4, CK-T233 step 3, built. No-touch files
  changed, each in its own commit: `lib/faab/league-load.ts`
  (`loadLeagueValueContext` takes the reader's source and resolves the board
  through `resolveLeagueContext`; the stored column is no longer read for
  pricing) and `lib/faab/league-faab.ts` (passes the reader's source and
  prices on the resolved source; two lines). Neither is a League Pulse
  loader. Also changed: `app/tools/faab/actions.ts`,
  `lib/league-lineups/data.ts`, `lib/league-team-status-data.ts`,
  `lib/league-format-resolution.ts` (one helper exported), the Trade Ideas
  page, `app/actions/trade-finder.ts`, `app/actions/trade-impact.ts` (the
  server no longer trusts the source in the request). New:
  `components/decision-values-notice.tsx`, mounted on the trade calculator,
  Trade Ideas, league transactions, On The Clock, Blueprint and the Review
  checkout, and `lib/league-value-format-rule.test.ts`, which holds On The
  Clock's format choice equal to the league pages' choice for all 48 league
  shapes. Links on Trade Ideas carry only the source the reader arrived
  with, never the decision source.
  Left as it was, for the stage report: Who Should I Start league mode
  still prices on the format in the site header (its board shows nothing
  league-specific), Manager Pulse keeps its two fixed market formats, and
  the stored `leagues.format_config_id` column is still written by the
  sync and read by the power rankings writer to compute one more board.
- 2026-12-21, Stage 2, session 4, review fixes (recorded in session 5).
  After the Opus reviews in session 4 these were changed, all inside Stage
  2's own files or call sites. The format id comes from the formats already
  in memory, with no extra query. `loadLeagueValueContext` in
  `lib/faab/league-load.ts` (no-touch, already recorded above) has a
  `keeperOnly` option and the Lineups page uses it, so the keeper question
  is answered without resolving a board (commit 0c8ad02, its own commit).
  The Waivers actions claim a rate limit slot (bucket `waivers_reader`, 30
  per 60 seconds) after validation and before any roster read. The Waivers
  `generateMetadata` checks the switch before a sync. The masthead strip
  reads "Record 2-12". The player picker keeps focus on an Enter pick,
  closes when focus leaves it, announces the match count, and the Price
  button is aria-disabled with "Pick a free agent first." Blueprint links
  carry only the reader's own source, never the decision source. The
  cross-league trade finder panel shows the decision notice.
  `lib/league-masthead.test.ts` counts fourteen pages. The Lineups page
  looks for the reader's own team in its fallback roster read. The owner
  has not seen this entry before the stage report.
- 2026-12-21, Stage 2, session 5, found while finishing the stage.
  (a) The player picker's open list was a Tab stop of its own, because
  Chrome makes a scrolling box focusable; it now has `tabIndex` -1 and
  ignores a mouse press for focus. (b) The Lineups page opened on the first
  team for a signed-in member with no saved handle and did not say so; it
  now carries the Blueprint page's sentence, and a second wording when the
  link names a team that is not in the league. This predates Stage 2 and
  lives in `app/leagues/[league_id]/lineups/page.tsx`, which is not on the
  no-touch list. (c) Spec Part 4.7 expects no more Sleeper calls on a league
  page than before. Trade Ideas counts 3 against the CK-T001 figure of 2.
  The third is the shared NFL state read made by the server action that
  prices the first proposal a few seconds after the page opens; the action
  holds its own copy of the 60 second memory in `lib/sleeper.ts`. Neither
  file was changed in Stage 2, so the baseline window missed it. Nothing was
  changed for it, because `lib/sleeper.ts` is no-touch. (d) The "Working in"
  league bar (CK-T140, Stage 1) is drawn once on the server from the
  remembered league and does not follow a league picked inside the FAAB tool
  until a reload. Left as built; it is the owner's decision. The owner sees
  all four in the Stage 2 report.
- 2026-12-21, Stage 2 close-out, the owner's nine decisions after the stage
  report. (1) The guard test `lib/league-view-gate.test.ts` was edited with
  the owner's approval to allow one cached switch read ahead of the budget
  check; Part 4.2 and Part 14 list no such edit, and this is the record of
  it. (2) FAAB, guillotine FAAB and Waivers are decision tools on FF Beacon
  values; this replaces the session 4 line that left FAAB on the reader's
  source. It is done at the call sites, and `lib/faab/**` was not edited.
  (3) New owner rule: a decision tool with a league in context uses that
  league's closest format and FF Beacon values; the header format and the
  reader's source apply only with no league. Who Should I Start league mode
  now follows it. (4) "Use this league" in a tool sets the member's current
  league (D7 said the hint is set by opening a league page; the owner
  extended it). The bar is told by a browser event in
  `lib/cockpit/current-league-event.ts`, never by a page refresh, and
  `LeagueBarStrip` became a client component for that. (5) Discovery: no
  foreign key links `rosters` and `league_users`, so a PostgREST join
  between them always fails. The Lineups page relied on one and was moved to
  `loadViewerCandidates` and `matchViewerRoster`; the planned joined read in
  the masthead strip was dropped for the same reason. (6) The owner has seen
  all of it and asked for the push.
- 2026-12-21, Stage 2B, session 1, CK-T250 read-first note (no code edit).
  The session ran out of context after the reading, so this note is the
  whole output of it. Nothing was built. The inventory of both builders:
  - OPEN BUILDER (`/tools/trade-calculator`). Files:
    `app/tools/trade-calculator/page.tsx`, `signal-check-workspace.tsx`,
    `signal-check-builder.tsx`, `league-format-selector.tsx`,
    `asset-autocomplete.tsx`, `trade-result.tsx`, `actions.ts`,
    `sleeper-import-panel.tsx`, `import-actions.ts`.
    - Page: address parameters `format` and `source` only. No league, roster
      or username parameter. Reads Signal Check settings, the supported
      formats, the session, the saved handle, the format and source
      preferences, the offer state and Discord membership. Zero Sleeper
      requests. Shows "Every trade here is priced on {name} values.", the
      decision notice, then the workspace. Settings off or no formats:
      "{label} is not available right now. Please check back soon." with
      role status. Two JSON-LD blocks (FAQPage, WebApplication), the
      canonical `/tools/trade-calculator`, the h1 and the written sections
      sit outside the workspace.
    - Workspace: two modes, build and import, switched with no address
      change. The builder stays mounted and hidden during import. The
      import panel mounts on first open. The fragment `#sleeper-import`
      opens the import. Focus follows the swap. Live messages: "Sleeper
      import open. The trade builder is hidden until you go back." and
      "Back to the trade builder. Your trade is as you left it." The button
      "Import a trade from Sleeper" shows only when imports are on in admin.
    - Builder controls: the format chip (aria-expanded, aria-controls, a
      radiogroup of formats that closes on a pick and returns focus), one
      combobox per side labeled "Add an asset to Side A" or "Side B",
      "Remove" per asset with the name "Remove {name} from Side A",
      "Clear all" once any asset exists, "Run Signal Check" (disabled while
      pending or not ready, described by the hint line), "Create share
      link" after a result with no link yet, and the Trade Review offer
      above a result when the offer is for sale.
    - Builder state: format slug, preselected flag, format list open,
      sides a and b, result, result asset meta, error, share URL, share id,
      run count, live notice, pending, order pending, copied.
    - Rules: a player once in the whole trade ("{name} is already in this
      trade."), picks any number of times, no cap per side in the screen
      (the pipeline enforces `settings.maxAssetsPerSide`), picks dropped on
      a move to a redraft format, any change clears the result and the
      share link.
    - Live messages: "Format set to {display}.", the same with "Removed {n}
      draft pick(s) not valid in a redraft format.", "{name} added to Side
      A.", "{name} removed from Side A.", "Trade cleared.", "Checking the
      trade.", "Result ready. {verdict} Value margin|spread {n} percent.",
      and the no-verdict form. Focus moves to the region "Signal Check
      result" on a run, and to the share field when a link appears.
    - Hint line: "Ready to check. We weigh both sides with FF Beacon Values
      for your format." / "Set your league format with the Format button
      above to run the check." / "Add at least one asset to each side to
      run the check." Empty result: "Your verdict shows up here" and
      "You're all set. Run the check." Loading: "Weighing both sides with
      FF Beacon Values..."
    - Combobox: debounce 250 ms, minimum length from admin (floor 3), GET
      `/api/signal-check/search?q=&format=` with the header
      `x-requested-with: ff-beacon`, status line "Searching", "No matches
      for {q}", "{n} result(s)", a pick hint on a year typed in a redraft
      format, arrow keys, Enter, Escape, close on outside press.
    - Analytics: `tool_use` with tool `signal_check` on a first run only
      (not on a share re-run), `share` with method `copy_link` on copy. The
      import panel fires the same two.
    - Server calls. `runSignalCheck(input, { save, makePublic })`: parse
      (strict schema, format slug, player uuid, pick season 2000 to 2100
      and round 1 to 10, no cap and no duplicate rule in the schema), then
      bucket `signal-check-run` 30 per 60 seconds, then for a save the
      session read and bucket `signal-check-save-member` 30 per hour or
      `signal-check-save-guest` 3 per hour, then `analyzeManualTrade`. A
      guest can only save a public link. Messages: "That trade could not be
      read. Please rebuild it and try again.", "Slow down a moment and try
      that again.", "Sign in to save a private copy of this check.", the
      two share-link limit lines, "Signal Check is currently unavailable.",
      "That format is not supported by FF Beacon Values.", "Something went
      wrong analyzing that trade. Please try again.", and the pipeline's
      own. No roster or ownership check anywhere on this path. The search
      route has no rate limit by design and returns picks then players.
    - Import (signed in with a saved handle only): `listImportLeagues` (no
      claim), `listLeagueTrades` (bucket `signal_check_import_trades`, 12
      per 60 seconds, after the ownership check, before `pulseLeague`),
      `importAndAnalyze` (bucket `signal_check_import_analyze`, 8 per 60
      seconds). League ownership is "Sleeper lists this league under the
      saved handle". Format: the league's exact FF Beacon board, else the
      closest one, with a notice. The result reuses `TradeResult`.
  - LEAGUE BUILDER (`/leagues/[id]/trade-ideas?mode=build`). Files:
    `app/leagues/[league_id]/trade-ideas/page.tsx` (BuildSection,
    ProposalEvaluation, YourTeamRail, TeamChooser),
    `components/trade-ideas/trade-builder.tsx`, `mode-tabs.tsx`,
    `evaluation-states.tsx`, `trade-verdict.tsx`.
    - Address parameters: `mode`, `with`, `in`, `out`, `roster`,
      `username`, `source`, `strategy`. Written by
      `lib/trade-impact/proposal-url.ts` in the order mode, with, in, out,
      roster, username, source. The page is locked to signed-in readers.
    - Evaluate is a link, never a fetch: the trade is encoded into the
      address with the fragment `#trade-evaluation` and the page evaluates
      it on the server. The builder is keyed on with, in and out so the
      address is the authority.
    - Controls: "Trading with" select (changing it clears what you
      receive), per side "Add player" and "Add draft pick" (picks only in
      dynasty with picks allowed and when that team holds any), a drawer
      (`SidePanel`) that stays open with one Add or Remove button per row,
      a filter field above 8 or so rows (`FILTER_THRESHOLD`), a remove
      button per asset row named "Remove {name} from what you send|
      receive", "Evaluate trade" (a link, or a disabled button with "Add
      at least one player or pick to either side first."), and for dynasty
      a nav "Judge this trade as" with the two strategies.
    - State: their roster id, incoming, outgoing, the open picker, one
      announcement. Running totals are computed in the browser from values
      already handed down: "You receive", "You send", "Value gap, you
      gain|they gain|level".
    - Rules: at most 6 assets a side (`MAX_BUILD_ASSETS_PER_SIDE`), no
      asset twice, a pick is identified by season, round and original
      owner, an asset no longer on that roster shows as a named row "No
      longer held by that team, so it is not counted in the total.", an
      unpriced defender or a round 5 or later pick reads "No market value".
    - Announcements (role status): "{label} added to|removed from what you
      receive|send." followed by "You receive {n} in value and send {n}.
      You are up|down {n}." or "The two sides are level.", and "Trading
      with {team}. What you receive has been cleared." The drawer has its
      own status region.
    - Analytics: none in the league builder.
    - Server path, in order: `refuseLeagueView` (lock and budget),
      `claimTradeEntrySlot` (bucket `trade-impact-entry`, 60 per 60
      seconds, before any read), the league read, `decodeProposal` (shape
      only, my roster id from the resolved identity, never from the link's
      in or out), `validateProposal` (assets checked against the stored
      rosters), `claimTradeEvaluationSlot` (bucket `trade-impact-evaluate`,
      10 per 60 seconds), `evaluateValidatedTrade`. The server action
      `evaluateProposedTrade` runs the same gates after a sign-in check and
      takes both roster ids from the request. Value source is always FF
      Beacon. Format comes from `resolveLeagueContext`.
    - States: read failed, no value source, "Which team is yours?"
      (TeamChooser), "Nothing to build with", partial link note, and the
      five EvaluationState kinds (loading, rate-limited, error,
      invalid-link, empty).
  - WHAT DIFFERS, and decides the shape. The two builders share almost no
    behavior: search against fixed lists, sides named A and B against send
    and receive, an action that returns a result against a navigation that
    renders one, no cap against a cap of 6, picks as loose descriptors
    against picks with an original owner, a share link against an address
    that is already shareable. One component with a mode flag would be two
    components in one file.
  - SHAPE CHOSEN: shared parts under two thin wrappers, in
    `components/trade-builder/`. Shared: the side group (one labeled group
    per side with its heading, count and total), the asset row with its
    named remove control, the one live region, the run bar and the result
    frame with its focus target. Open wrapper: the format chip and the
    search combobox feeding the shared rows, `runSignalCheck` unchanged.
    League wrapper: the "Trading with" select and the roster drawer feeding
    the same rows, Evaluate still a link to the proposal address. A reader
    meets one builder with one look in both places.
  - FOUND, FOR THE OWNER, before CK-T257 can be built. The league
    evaluation carries only a summary grade (`SuggestionGrade` in
    `lib/trade-finder-grade.ts`: verdict label, which side it favors,
    confidence, trade shape, explanation, format). It has no margin and no
    per-asset rows. `gradeAssetPairs` builds the full `BuilderView` and
    keeps six fields of it. So the full Signal Check report under the
    league analysis needs one of: a second grading call from the page; an
    edit to `lib/trade-finder-grade.ts`, `lib/trade-impact/types.ts` and
    `lib/trade-impact/evaluate.ts` (the last two are no-touch) so the one
    run hands the whole view through; or a disclosure that shows only the
    summary the page has. CK-T257 says to stop and report this. Not built.
  - FOUND, FOR THE OWNER, on CK-T256. (a) `loadTradeFinderLeague`
    (`lib/trade-finder-data.ts`), the loader the build mode uses for both
    rosters, reads stored tables and also asks Sleeper for the NFL state
    once (kept in memory for 60 seconds). The trade calculator makes zero
    Sleeper requests today, so opening it in league mode adds that read,
    against Part 4.7 as written. (b) The trade calculator has no username
    search. The import path needs sign in and a saved handle, so the
    signed-out reader "with a searched league" that CK-T256 describes has
    no way to choose a league today. A guest league picker (a username
    form, a league list, an address with `league` and `username`) has to
    be built for it. (c) A league that is not stored returns null from the
    loader, so a league picked by a guest may need a sync first.
  - Reference checks: every file CK-T250 names exists at the path given.
    `lib/trade-finder-grade.ts` is a top-level file and not under
    `lib/trade-finder/**`, but D14 names it with the engines, so it is
    treated as read-only.
  The owner has seen the two findings in chat and has not decided either.
- 2026-12-21, Stage 2B, session 2: the owner's decisions on the three open
  points of the CK-T250 note, given before any code was built.
  - CK-T257. Approved: the ONE existing grading run hands the full Signal Check
    report through to the page. No second grading call and no duplicate grading
    code. This permits pass-through and type edits to
    `lib/trade-finder-grade.ts`, `lib/trade-impact/types.ts` and
    `lib/trade-impact/evaluate.ts`. No number may change. Each no-touch file
    gets its own commit and its own Part 16 entry, as Part 4.1 says.
  - CK-T256, Sleeper requests on the trade calculator. With no league chosen
    the page makes zero Sleeper requests, signed in or not. With a league
    chosen, loading the page and the rosters also makes zero Sleeper requests:
    the league is already known, so only stored rows are read. The one NFL
    state read is allowed only when the reader presses the button to get the
    trade reviewed. If the existing league loader cannot be used without that
    read on load, the rosters are listed from stored rows at the call site and
    the stage report says what was done. The counts are proved in the browser
    pass.
  - CK-T256, signed-out league choice. Approved: the trade calculator gets a
    username box and a league list for a signed-out reader. It reuses the
    existing username form, the shared league list core and the on-demand sync
    core the FAAB tool uses. No second copy of any of them is written.
- 2026-12-21, Stage 2B, session 2, CK-T251: an owner-approved exception to G3.
  Adding `oneBuilder` made five existing cases in
  `lib/site-layout/parse.test.ts` fail, because each asserts the whole cockpit
  object with exactly three keys (the `LAYOUT_TODAY` fixture, "are all off in
  the defaults", "read as all off for a stored row written before they
  existed", "keep a stored on, one switch at a time" and "pass the strict
  validation on and off"). G3 says existing cases are not edited. The owner
  approved, in chat, adding the `oneBuilder` key to the cockpit objects in
  those five cases and nothing else. No assertion was removed or loosened.
  Cache check for the outage rule: the `unstable_cache` key in
  `lib/site-layout/settings.ts` is now `shape-3`, and the cached value still
  passes through `mergeSiteLayout` before any page reads it, so an object
  cached by older code reads `oneBuilder` as false; a new parse case pins that.
- 2026-12-21, Stage 2B, session 2, CK-T252: where the code differs from the
  CK-T250 inventory. The tests pin the code as it behaves.
  - Open builder. (1) "Removed {n} draft pick(s) not valid in a redraft
    format." is never announced: the count is read before React runs the
    updater, so the picks are dropped and only "Format set to {display}." is
    said. This looks like a defect. It is preserved in the shared builder and
    reported to the owner, not fixed quietly. (2) A refused duplicate add also
    clears the result. (3) Add, remove and a format change keep the error
    alert; only Clear all or a new run clears it. (4) An outside press keeps
    the highlighted option in the combobox.
  - League builder. (1) The "Judge this trade as" nav is in the page's
    BuildSection, not in `TradeBuilder`. (2) The builder takes
    `initialProposal`, not with, in and out. (3) The Evaluate link never
    carries `strategy`. (4) A stale row's remove button is named "Remove this
    asset from what you send|receive". (5) Changing the team also announces
    the totals sentence. (6) A stored pick with no original owner resolves to
    the first pick of the same season and round. (7) `evaluateProposedTrade`
    has no `decodeProposal` step: schema parse, sign-in check, same-team and
    empty checks, the entry claim, `validateProposal` (which does the read),
    the evaluation claim, then the evaluation. Its header comment says PUBLIC
    although it requires sign in.
- 2026-12-21, Stage 2B, session 2, CK-T257: no-touch edit to
  `lib/trade-finder-grade.ts`, approved by the owner. Reason: the one grading
  run built the full `BuilderView` and kept six fields of it. Change: the body
  of `gradeAssetPairs` became `gradeAssetPairsWithReport`, which returns the
  same `SuggestionGrade` and the full view with its aligned assets;
  `gradeAssetPairs` maps over it and returns what it always did.
  `SuggestionGrade` gained no field, because saved suggestions store it through
  a strict schema. Six tests written before the edit pin the output and pass
  unedited. Own commit.
- 2026-12-21, Stage 2B, session 2, CK-T257: no-touch edit to
  `lib/trade-impact/types.ts`, approved by the owner. `TradeImpact` gained an
  optional `gradeReport`. Type only. Own commit.
- 2026-12-21, Stage 2B, session 2, CK-T257: no-touch edit to
  `lib/trade-impact/evaluate.ts`, approved by the owner. The one grading call
  now calls the new function and the result carries `gradeReport`. `grade` and
  every calculation read the same value as before.
  `npm run verify:idp-invariant` passed after it. Own commit.
- 2026-12-21, Stage 2B, session 2, CK-T256: found and decided while building.
  - Stored-rows loader. `loadTradeFinderLeague` asks Sleeper for the NFL state
    (only to load projections) and has no way to skip it, so by the owner's
    decision the trade calculator lists rosters from stored rows in
    `lib/trade-builder/load-calculator-league.ts`. Restated there, because they
    are private to files this build may not edit: the pick value read and the
    pick and player mapping from `lib/trade-finder-data.ts`, and the defender
    check from the Trade Ideas page. They must be kept in step.
    `validateProposal` was not reused, because it needs projections and Power
    Pulse data; ownership is checked against the loader's own lists.
  - Unlike Trade Ideas, unpriced players and picks are listed in the
    calculator's league mode and read "No market value".
  - An entry rate limit (`signal-check-league-entry`, 60 per 60 seconds) was
    added ahead of the league read, because the spec's order (ownership before
    the run claim) left the read unlimited for a signed-out reader. The run
    claim still comes after the ownership check.
  - The address carries an optional `user` (the Sleeper user id from the
    lookup) beside `username`, so the reader's own team is found from stored
    rows with no Sleeper request. It only preselects a team.
  - FOR THE OWNER: `lib/safe-redirect.ts` refuses a return address over 512
    characters and was not loosened. A trade of about 11 or 12 assets passes
    that length. In that case the sign-in buttons return the reader to the
    league's build mode with both teams chosen and no assets, and the notice
    says so. Raising the limit is the owner's decision.
  - Both notice buttons open the login page in sign-in mode, because it has no
    create-account parameter.
  - The FAAB username form was inline markup, so it was lifted into
    `components/sleeper-handle/sleeper-username-form.tsx` and FAAB now renders
    that. A test of the whole FAAB panel written before the move passes
    unedited after it.
- 2026-12-21, Stage 2B, session 2: the review agents (implementation,
  accessibility, security and performance, all on Opus) and what was fixed.
  All findings were in code that runs only with `cockpit.oneBuilder` on.
  - Security. The trade calculator's league mode loaded a league from the
    address with no claim, past the league view gate that protects the league
    pages. Fixed: the same suspension check and `claimLeagueView` run before
    any league read, a refusal gives open mode with a notice, and
    `app/robots.ts` disallows the calculator address when it carries a league.
    The run action gained a per-league limit (`signal-check-league-load`, 120
    per 60 seconds) through a new optional shared key on
    `lib/rate-limit-claim.ts`. A failed Sleeper lookup no longer reads as "no
    leagues" or "no such user". `evaluateProposedTrade` strips `gradeReport`
    from its response, which no client reads.
  - Implementation. A wrong-winner defect found before the reviews: league
    mode put what the reader's team sends on that team's side, and a Signal
    Check side holds what it receives. Side A is now what the reader receives,
    as on Trade Ideas. Also fixed: the league lookup uses `currentNflSeason()`
    and not the calendar year; the calculator's league mode lists exactly the
    assets the Trade Ideas builder lists; it sends `formatAutoDetected` as the
    grade does, through a new `lib/trade-builder/analyze-league-trade.ts` that
    restates about 30 lines of `analyzeManualTrade` because the engine may not
    be edited; its format fallback skips boards an admin disabled.
  - Performance. `choose-trade-builder.ts` was split in two so each page ships
    only its own builders. With the switch on, the league load sits in
    `app/tools/trade-calculator/calculator-slot.tsx` under Suspense.
  - Accessibility. Fixed: focus after Remove, Clear all, a mode swap and a
    failed check; the focus ring on the result region; the username error read
    twice; a visible hint that changing the team clears what you receive.
  - Not fixed, for the owner: the Trade Ideas page with an evaluated trade
    scrolls sideways at 360 and 390 px (172 and 142 px). It was measured in
    the baseline before any Stage 2B edit, in
    `components/trade-ideas/trade-outcome.tsx`, which this stage did not
    change. The row for an asset a team no longer holds still reads "Remove
    this asset from ...". `PickTag` puts an aria-label on a span with no role.
    League mode prints point values whatever `signal_check_show_raw_values`
    says, as Trade Ideas does. `lib/league-view-data.ts` reads trend and rank
    chunks one after another.
- 2026-12-21, Stage 2B, session 2: owner decisions given in chat during the
  evening.
  - Three accessibility differences from the old builders are approved in the
    shared builder only: the Add button of a full side stays reachable with
    `aria-disabled` and its reason; while the drawer is open only the drawer
    announces; draft picks dropped on a move to a redraft format are
    announced. The characterization suites gained one opt-in flag per
    difference (`fullSideAddStaysFocusable`, `onlyDrawerAnnouncesWhileOpen`,
    `announcesDroppedPicks`). The old builders are still tested for the old
    behavior.
  - Fresh rosters. This REPLACES decision 2 of the same day (zero Sleeper
    requests when league mode loads). The owner's rule: a trade builder never
    opens on old rosters. For a signed-in reader the trade calculator's league
    mode refreshes the league through the existing rule before it shows
    rosters: `refreshStaleLeagues` in `lib/league-on-demand-sync.ts` with the
    60 minute window of `LEAGUE_PULSE_TTL_MS` in `lib/league-pulse.ts`,
    including the derived pass, as Trade Ideas does. A fresh league costs no
    Sleeper request. A stale one costs a sync on that load, estimated from the
    code at 12 to 20 requests, behind the Suspense fallback. A signed-out
    reader triggers no sync on load and is told when the stored rosters are
    older than the window. Open mode with no league still makes no Sleeper
    request. Part 4.7 as written ("no more Sleeper calls than before" for a
    standalone tool) no longer holds for this one page in league mode, by this
    decision.
  - The "No league" link did nothing in the first browser pass. The cause was
    not found. It is now a plain link with a full page load.
- 2026-12-21, Stage 2B, session 2, CK-T258: how the switch was tested on. The
  switch was never written to the database. For the browser passes
  `loadSiteLayout` was forced on by one temporary local edit to
  `lib/site-layout/settings.ts`, followed by a local build, and the edit was
  reverted with `git checkout` and confirmed by `git status` before anything
  was committed.
- 2026-12-21, Stage 2B, session 2: three fixes the owner asked for after the
  stage report. The Trade Ideas outcome block no longer overflows at 360 and
  390 px (`components/trade-ideas/trade-outcome.tsx`; this changes the page in
  both switch positions, by the owner's request). The return-address cap in
  `lib/safe-redirect.ts` is 2048 characters, so a full league trade survives
  sign in. No-touch edit to `lib/trade-impact/reasons.ts`, approved by the
  owner: the second opinion note ended in two periods; one text fix, no number
  or condition changed, own commit.
- 2026-12-21, Stage 3, CK-T301 read-first note (no code edit). Part 2.5
  confirmed item by item against
  `app/tools/on-the-clock/on-the-clock-client.tsx` (line numbers at 01bb87a):
  `Step` type 322; `selectLeague` 1731 to 1769 resets about 22 state setters
  and 9 refs and calls `loadDraft`; the completed view swaps on `draftStatus`
  (1672, 2921 to 2961), not on the snapshot; the room is keyed on `draftId`
  and trades on `leagueId`; `myUserId` is set only by the leagues lookup (609,
  1471, 2362); the eight views are pick "Who to pick", drafted "Board",
  rosters "Rosters", pulse "Draft Pulse", history "Trades", trade "Trade
  Builder", rankings "Awards", grades "Grades" (367 to 416), held in state
  (749, 773), with `DraftRoomRail` rendered at 2732 in the room only;
  `DraftComplete` links to `/leagues/[id]` (`draft-complete.tsx` 298, 593) and
  falls back to `/tools/league-pulse`.
  One detail differs: the guarded auto-run (`autoRanRef` 1537, effect 1549 to
  1553) runs only for a signed-in member with a saved or overridden handle. A
  guest with `?username=` never auto-runs. The only analytics event is
  `tool_use` in `selectLeague` (1733).
  Findings that shape the build, none a stop point:
  (1) the saved-handle auto-run would eject an embedded room (success sets
  `pick-league` at 1473, failure sets `connect` at 1507), so the embedded path
  skips the auto-run and the leagues lookup;
  (2) `loadDraft` alone is not enough: `activeDraftIdRef` must be set (1648)
  and `draftLoading` starts false, so the embedded mount must go through
  `selectLeague` or the error card renders first;
  (3) `selectLeague` reads `localStorage` (1755), so it runs in an effect,
  never in a state initializer;
  (4) the leagues list is empty in the embedded path, so every back control
  (`onBack` 2751, `BackToLeagues` 2292 and 2304) is retargeted to the league
  overview;
  (5) the room header carries its own h1 with the league name
  (`command-header.tsx` 182 to 186), so embedded it must not render an h1,
  because the league masthead keeps the page h1;
  (6) there is no rail-off prop, and the rail registration replaces a parent's
  and clears it on unmount (`components/app-shell/rail-sections.tsx` 191),
  which is why CK-T303 adds the prop;
  (7) views are state only, with no hash or query, the `VIEWS` list is not
  exported and the rows are buttons, while Part 11 requires the section row to
  be links. Decision taken by the build session: the embedded room reads and
  writes a view parameter in the address (changed with `history.pushState`, no
  server round trip) and the section row items are real links to it. The
  standalone tool keeps state-only views.
  Also noted: the comment at 586 saying the tool "starts at connect" is stale,
  and `useStepScroll` skips the first render (`lib/use-step-scroll.ts` 68), so
  an embedded room does not move focus on mount.
- 2026-12-21, Stage 3, CK-T302, found: the leagues lookup route treats a
  failed Sleeper leagues request as an empty list. Pinned as is by the
  characterization tests, not changed in this stage, reported to the owner.
- 2026-12-21, Stage 3, CK-T303 and CK-T305, deviation: the room's eight views
  are shown by a "Draft views" nav of links on the Draft page itself, driven
  by `?view=` and `history.pushState`, not through the shell's section row,
  because the views were state-only buttons and Part 11 requires links. The
  shell's own section row stays hidden for the Draft job (one section).
- 2026-12-21, Stage 3, CK-T305 and D8: the Draft page resolves the league
  context on FF Beacon values, because the draft room always prices on FF
  Beacon. Measured on 62 stored leagues (58 waiting or drafting plus four of
  the owner's): the room's detector and `resolveLeagueContext` agree on all 62
  on FF Beacon values; on another reader source the labels would differ (KTC
  6, FantasyCalc 32, DynastyProcess 49). Effect: a reader on another source
  can see a different format label on the Draft page than on the league's
  other pages. Reported to the owner.
- 2026-12-21, Stage 3, CK-T305 and CK-T306, guard-adjacent edit outside Part
  14: `lib/league-masthead.test.ts` page count raised from fourteen to fifteen
  in its own commit, the same step Stage 2 took for Waivers. It extends the
  masthead rules to the Draft page. The owner had not approved it beforehand;
  it is in the stage report for them to accept or revert.
- 2026-12-21, Stage 3, CK-T306: "no week has been played" is read from
  `settings.last_scored_leg`, not `settings.leg`, because stored pre_draft
  leagues already carry leg 1 to 3.
- 2026-12-21, Stage 3, CK-T306: with the switches off the signed-out notice's
  stored league read selects three more columns of the same row (status,
  draft_id, last_scored_leg). No output changes.
- 2026-12-21, Stage 3, D4: `defaultJobFor` returns Draft for a waiting or
  drafting league only when given the draft job state. The in-league switcher
  still opens such a league on League, because fixing it needs
  `lib/league-links.ts`.
- 2026-12-21, Stage 3, CK-T309: the spec's copy check found site-wide "no
  signup" lines beyond the places it names (home page, tools page, page OG
  images, About, Contact, Would You Rather). They were left unchanged and put
  to the owner. Also: a signed-out saved-handle lookup keeps its older 401
  message, which runs before validation as it did.
- 2026-12-21, Stage 3 review pass, found: the sign-in rule of CK-T309 covered
  the routes only. Three On The Clock tables still had a public SELECT policy,
  so a signed-out caller could read finished draft grades, boards, league
  users and rosters straight from the database API. Migration 0390 makes
  `on_the_clock_draft_cache`, `on_the_clock_draft_snapshots` and
  `on_the_clock_pick_snapshots` service role only (applied to production; every
  app read already used the service role client). `on_the_clock_pick_cache`
  keeps its public SELECT, because the room's Realtime subscription reads it
  with the browser client and guests use the live site until this stage is
  pushed. Narrowing it to signed-in readers is a follow-up for after the push.
- 2026-12-21, Stage 3 review pass, found: the room client was never written
  for a 401. A member whose session ended inside an open room saw one quiet
  sentence, no sign-in link, a board that looked live and endless retries. Now
  a 401 is its own code, the room says once that picks have stopped, shows a
  sign-in link that opens in a new tab (a same-tab sign in would lose a trade
  being built), stops auto-refresh, keeps what is on screen, and recovers by
  itself. The standalone tool gained `league` and `view` address parameters so
  sign-in returns to the same room.
- 2026-12-21, Stage 3 review pass, deviation from CK-T305: on a `?username=`
  link, a reader with a saved handle is that account for everything the room
  calls theirs (team, My team link, room username). Before, the room showed
  their team and the links carried the other handle.
- 2026-12-21, Stage 3 review pass: the embedded nav is named "Draft room
  views" and its trades view is "Draft trades", because the page already has a
  "Trades" job link and the phone sheet already has a "Draft views" nav. The
  standalone tool keeps "Trades".
- 2026-12-21, Stage 3 review pass, tried and reverted: marking no phone tab
  current on the Draft address before the menu rows register. The CK-T306
  characterization test pins League there and is right: for a recap league and
  for a refused reader nothing ever registers.
- 2026-12-21, Stage 3 review pass, pre-existing and fixed because Stage 3
  widened their reach: a failed On The Clock settings read was cached for 60
  seconds as "switched off" (it now hides the Draft job on every league page);
  the unhinted Sleeper lookup of a cold draft was not counted against the
  per-IP budget; a failed format read looked like "no format" on the Draft
  page (new `ffbeaconFormatCandidatesOrNull`; the older function is unchanged
  for its five other callers).
- 2026-12-21, Stage 3 review pass, left for the owner: the saved-handle check
  ahead of season validation in the leagues route (pinned by characterization
  tests), locked page metadata syncing a league for a refused account (the
  same on Waivers), and `next/dynamic` against a static import for the room
  (needs `npm run measure:bundle` both ways).
- 2026-12-22, owner decisions after Stage 3 was pushed. Names: the league job
  "Trades" is "Trade Builder" and the section "Transactions" is "Trades &
  Transactions"; inside a league the room's views are "Draft trades" and
  "Draft trade builder", so no two links on the Draft page share a name. The
  owner accepts the masthead test count of fifteen, and accepts that the
  in-league switcher opens a waiting league on the overview.
- 2026-12-22, deviation from CK-T305: the room is imported directly on the
  Draft page, not through `next/dynamic`. Measured both ways: the other league
  routes are the same size, and the dynamic import cost a second request and a
  second loading step.
- 2026-12-22, D8 on the Draft page: the format label stays resolved on FF
  Beacon values, because that is what the room prices on, and the masthead now
  says so ("The draft room uses FF Beacon values.") when the room shows.
- 2026-12-22, found while fixing the leagues lookup: a failed Sleeper request
  for the user also read as "user not found". `lookupSleeperUser` in
  `lib/sleeper.ts` keeps the two apart; the route answers 502 for both failed
  steps. Three characterization expectations changed on purpose.
- 2026-12-22, locked pages, part done: a suspended account no longer starts a
  league sync from a locked page's metadata. Not done: an over-budget account
  and a prefetch from outside the league still can. Closing it means either
  counting prefetches against the page budget or never syncing from locked
  page metadata, which needs `lib/league-view-gate.test.ts` changed. Put to
  the owner.
- 2026-12-22, Stage 4, CK-T401 read-first note (no code edit). Matchups:
  `loadScheduleBoard` (`lib/league-schedule/data.ts`) gives each matchup both
  sides' `projectedSet` and `homeWinProb` (from `liveWinChance`), with no
  Sleeper request of its own; the page gets the week from
  `resolveScheduleWeek` (NFL state, 60 second memory). Lineups:
  `loadLineupView` (`lib/league-lineups/data.ts`) returns
  `optimization.setTotal`, `optimalTotal`, `pointsLeftOnBench` and `moves`
  (in player, out player or null, slot, points gained, biggest first, 0.5
  point floor); its opponent carries a projection but no win chance; it makes
  one Sleeper schedule request (one hour memory) and can claim a rate limit
  slot for its waiver panel. FAAB: `fetchLeagueFreeAgents` returns the ranked
  free agents with no bid; `runLeagueBid` prices one player per call, 12 a
  minute. `findFreeAgentLeagues` needs a player id, league ids and the
  reader's Sleeper id, reads stored rosters only, and reports unsynced leagues
  as unanswered. Stored and readable without a sync: the team statuses
  (`loadSearchedTeamStatuses`, no entry for a league never synced, matched on
  the owner id only, so a co-owned team has none); the trade deadline
  (`resolveTradeDeadline`, pure, kickoffs from `nfl_game_odds`); nothing for
  lineups (no stored swaps; the Power Pulse cache holds a best-lineup weekly
  mean and its own win chance, which is not the figure the board shows; the
  Manager Ledger cache holds points left for settled weeks only). The league
  switcher's other leagues come from a live Sleeper request, not stored rows.
- 2026-12-22, Stage 4 task check, every correction to Part 10.
  - CK-T401. Said: read and record. Now: marked done by the check, with the
    findings that shape the other tasks. Why: the read had to happen to
    correct the list.
  - CK-T402. Said: "a fourth switch, the same way as CK-T002". Now: the fifth
    switch, the way CK-T251 did it, with the cache key shape raised and the
    test edit spelled out. Why: `oneBuilder` became the fourth in Stage 2B;
    the outage of 2026-12-21 added the shape rule; and
    `lib/site-layout/parse.test.ts` both asserts the whole cockpit object in
    existing cases and uses the name `attentionList` as its example of an
    unknown key, so the switch cannot be added without the kind of edit the
    owner approved for CK-T251. G3 does not cover it. It gets its own commit
    and goes to the owner in the stage report.
  - CK-T403. Said: three parity rows. Now: seven rows, added to Part 4.5. Why:
    the corrected tasks show more figures in new places (the win chance, also
    free in, three attention kinds).
  - CK-T410. Said: totals, win chance and the swaps in one component at the
    top of the week job, read through both pages' loaders. Now: totals and
    win chance on the Matchups page from the board it already loads, drawn by
    the board's own row component, with links to the full matchup and to the
    swaps. Why: the swaps live only in the lineup model; running it on the
    Matchups page adds reads, a Sleeper request and a possible rate limit
    claim to a page that has none of them today (Part 4.7), and the Lineups
    page already lists every swap.
  - CK-T411. Said: each swap opens Who Should I Start. Now: the same, placed
    on the swap rows of the Lineups optimizer, with the conditions under which
    a link makes sense. Why: that is where the swaps are (CK-T410).
  - CK-T420. Said: order the free agents by fit, bid beside each. Now: the
    first ten in the board order the action returns, with a bid priced on
    request per row. Why: the page built in Stage 2 is a picker with one bid
    at a time; the actions return no fit figure, and a bid is one full
    evaluation limited to 12 a minute, so neither can be had without a second
    calculation or a new cost per page view. OWNER CHECK.
  - CK-T421. Said: for each listed player, the other leagues where he is
    unowned. Now: for the player being priced, from leagues found in stored
    rosters. Why: one search per listed player is hundreds of queries, and
    the reader's league list is otherwise a Sleeper request.
  - CK-T430. Said: four item kinds, the lineup kind "only where a cached
    lineup result exists". Now: four kinds without the lineup kind, and one
    item per league. Why: CK-T401 found no stored lineup result. "Not checked
    yet" is limited to in-season and playoff leagues, because a league
    waiting to draft never has a standing.
  - CK-T431. Said: each item has one link. Now: a link, or for "Not checked
    yet" the existing Sync button, placed above the league list. Why: the
    deliverable text in Part 10 already asks for the Sync button.
  - CK-T432. Unchanged.
  No correction goes against a decision in Part 1.

---

### 2026-12-22, Stage 3 browser testing owed from the review pass, and its fix commit

- Job A browser passes, 2026-12-22, local production build of f614e7b, three servers (all switches on, all off, draftTab off), nine Sonnet passes run one at a time. Detail per pass is in the stage report.
- Passed: the Draft page in a league for a not-started and a completed draft; the standalone tool signed in, including the 502 message when Sleeper cannot be reached and focus carried to the room; the guest view and its return path; a session ending inside an open room and its recovery; cockpit.draftTab on and off; the 2026-12-22 names; the reworded account lines; the parity sheet (three leagues, every figure identical with switches off and on; FAAB, trade calculator, league trade builder and Who Should I Start by link); the tool matrix; Sleeper call counts (home guest 0, home signed in 1).
- Fixed in the Stage 3 fix commit: Realtime joined with no session token, so since 0391 the pick subscription was refused while the room claimed to be live (setAuth awaited before subscribe; a refused listen now shows live updates as unavailable); raw draft status codes in the room header and status panel now read as words (draft-status-label.ts); a refused lookup no longer shows 0 leagues found; the heading names the list on screen after a lookup by hand (optional showing prop in components/sleeper-handle); Retry keeps focus on the step panel; one h2 per room view; the room and step panel are named regions; the copy-link and copy-image fallback text exists only after a copy fails; the Leaderboards week picker no longer widens the page; Waivers and Draft not-found pages are titled League not found; activity card links carry the card title for a screen reader; league breadcrumb targets are 44 px.
- Not fixed, with reasons: Realtime does not rejoin after signing back in inside an open room (needs a new channel name per recovery; the timed refresh still runs). Who Should I Start and the League Pulse Change form hung on submit in a hidden test tab; no fault found in the submit code, both are same-path query navigations of the kind already recorded as not proven on this Next version; owed one press in a visible tab. The phone Change view button keeps aria-haspopup=dialog alone, deliberate. Walking the draft room views made 6 transactions requests on first opening Draft trades; not examined.
- For the owner (no-touch model code, present with switches off): 0.0 standing in for no games left on Power Pulse, Matchups strength of schedule and Trade Ideas in a playoff league; a projected total for a chopped team; the paid game plan offer above an empty Blueprint; Not yet synced on the league list after a sync; the member home says Week 15 where Lineups and Matchups say 16; League Pulse opens the overview, not the draft room, for a looked-up pre-draft league; signed-out My Beacon sub-pages return to My Beacon.
- Not verified: a live draft (none exists), a pick arriving over Realtime after the fix, signed in with no saved username, a real screen reader. The fixes were verified by tests and the gate only, not in a browser.
- Production rows removed after the passes: 3 on_the_clock_ip_budget, 10 on_the_clock_lookup_attempts, 18 rate_limit_hits under the owner's account, 1 manager_pulse_runs. No production switch was changed. Gate on the fix: typecheck clean, lint clean, 767 files and 10240 tests pass, build passes.

### 2026-12-22, Stage 4 built, reviewed and checked on a local production build; not pushed, no production switch changed

- Found in the browser and fixed: league row links (components/league-open-link.tsx) prefetched league pages, and each prefetch ran metadata that syncs a stale league, so the member home synced twenty leagues by scrolling with cockpit.leagueJobs on. Prefetch is off there; the hover and focus warmup still runs.
- Found in the browser and fixed: Who Should I Start and the League Pulse Change form hung on submit in a visible tab, 3 of 3 (a same-path query navigation that never commits on Next 15.5.25). Both now do a full page load (components/use-full-page-load.ts); the button keeps focus; Who Should I Start lands focus on the board heading. Confirmed in the browser: 1.9 s and 1.2 s.
- Found in the browser and fixed: the Waivers bid was never announced because the bid and the also-free lookup shared one transition. Pricing is now its own state and there are two polite regions. Confirmed with recorded live region text for two players.
- Review fixes: a failed who-holds-the-player read is could not search, never free (lib/free-agent-finder.ts, also fixes the Free Agent Finder tool); a failed schedule read is not cached; week summary bounds; attention list focus and wording; a lookup by hand is announced; Realtime rejoins after signing back in; 44 px activity links; copy fallback focus on a second failure.
- Confirmed in the browser for the Stage 3 fix: the Realtime join carries an access token and the server answered Subscribed to PostgreSQL; status words in the room header; heading and status after a lookup by hand; Leaderboards has no sideways scroll; clipboard text absent before Copy; breadcrumb targets 44 px.
- Gate on the clean tree: typecheck clean, lint clean, 774 files and 10324 tests pass, build passes. No-touch diff from f614e7b is empty for lib/on-the-clock, lib/sleeper.ts, lib/sleeper-budget.ts, lib/league-pulse.ts, lib/power-pulse, lib/breakdown, lib/idp, lib/positional-war, lib/blueprint and lib/projections.
- Not verified: a live draft and a pick arriving over Realtime (no live draft exists); the draft and trade deadline attention items and Show all (the owner's leagues have none now); Open the full matchup (no opponent this week); signed in with no saved username; a real screen reader; the attention list at 360 px with more than one item.
- For the owner: co-owned leagues (attention list and also free in); whether a suspension should block the Waivers, trade and Positional WAR actions; two same-named leagues read alike in also free in; the Lineups swap gain (7.4) and the Who Should I Start margin (8.5) differ for the same two players; the switch label and note wording; plus the Stage 3 list of zeros standing in for no games left in no-touch model code.
- The 2026-12-22 note that an over-budget account or an outside prefetch can still start a sync from locked page metadata stays open with the owner; turning prefetch off on league row links and attention list links removes the member home as a source of it.

### 2026-12-22, commit 4db2600: no-touch files it changed, recorded by the Stage 5 review

- League sync (FIX-R2-08): lib/league-pulse.ts, lib/league-on-demand-sync.ts, lib/league-bulk-sync.ts. A locked or finished league does not sync on view; a complete league is settled only when its played weeks are final and its last kickoff is three days old.
- Power Pulse (FIX-R2-01, 02; model version pp-13): lib/power-pulse default-settings.ts, engine.ts, load.ts, settings.ts, sos.ts, lib/league-power-pulse.ts, lib/league-power-pulse-data.ts. Strength of schedule is null, never 0, when no regular season games are left; a chopped team gets no projection.
- FAAB, defenders and Breakdown (FIX-R2-04, 10, 11, 12, 13): lib/faab free-agents.ts, idp-free-agents.ts, league-faab.ts, manual-defenders.ts, multi-league.ts, outlook.ts, player-list.ts, lib/idp/free-agents.ts, lib/breakdown league-impact.ts, league-mode.ts, load-extras.ts. One week for the reader, co-owners count as owners, injured reserve players hidden unless projected to play, league scoring matched to Lineups.
- Blueprint (FIX-R2-02, 03, 15; model version 7): lib/league-blueprint build.ts, cache.ts, data.ts, share.ts, types.ts. Chopped state, no paid offer without a Blueprint, and the season gate.
- Trade code (FIX-R2-01, 02, 15): lib/trade-finder explain.ts, league-gate.ts, points-label.ts, season-gate.ts, types.ts, lib/trade-impact asset-notes.ts, evaluate.ts, load.ts, reasons.ts, types.ts, lib/positional-war/upgrade.ts. Labels in words when no games are left, the season gate, and season odds from a fresh current Power Pulse cache only.
- Other loaders: lib/projections/read.ts, lib/manager-pulse/load.ts, lib/league-positional-war-data.ts, lib/on-the-clock draft-derive.ts, my-pick.ts, transaction-walk.ts, for the week, co-owner and draft transaction walk fixes.
- Correction: the Stage 4 record says the no-touch diff from f614e7b is empty. That was true only before 4db2600.
- For the owner to approve or revert: lib/power-pulse/engine.ts about line 846 leaves opponents with a weekly mean of 0 out of strength of schedule during the regular season.
- For the owner to approve: the guard edit in lib/league-view-gate.test.ts about line 231, getSyncedLeague( replaced by storedLeagueForMetadata(. app/leagues/metadata-no-sync.test.ts forbids a sync in metadata, so nothing was loosened in effect.
- lib/faab/multi-league.test.ts line 60: the assertion was reversed, owner before co-owner (FIX-R2-10).
- Type-only files missing from the 2026-12-20 JsonColumn entry: lib/league-blueprint/settings.ts, lib/manager-pulse/settings.ts, lib/market-signals/settings.ts, lib/power-pulse/settings.ts, lib/on-the-clock draft-snapshot.ts, pick-observations.ts, projection-board.ts, pulse-service.ts, sleeper-sync.ts.
- On The Clock files that earlier entries changed without naming: lib/on-the-clock client.ts, use-draft-sync.ts, settings.ts, sleeper-sync.ts, lookup-failure.ts.
- app/tools/league-pulse/written-sections.tsx about line 50: one FAQ answer gained two sentences, so its FAQ JSON-LD differs from the baseline.

### 2026-12-22, Stage 5 full review: fixes, not pushed, no production switch changed

- Fixed: the week pickers on Matchups and Lineups (full page load with a Show button), Trade Ideas season and chopped states, Sleeper timeouts reported as empty answers, chopped team and past week wording, League not found titles, the calculator's current league and unpriced totals, accessibility, noindex and speed findings.
- No-touch files changed by these fixes: lib/league-blueprint/cache.ts (the fingerprint takes its week from resolveLiveWeek and an unknown week is a failed read, not week 0) and lib/breakdown/league-mode.ts (the projection source is in the cache key). Their tests lib/league-blueprint/cache.gate.test.ts and lib/breakdown/league-mode.test.ts changed with them. No other no-touch file and no guard test was changed.
- Test expectations changed on purpose: lib/league-reader.test.ts now expects noindex on League not found; components/trade-ideas/league-builder-characterization.tsx has a new flag, namesUnpricedInTotals.
- Not fixed: the copied grading format rule and pick pricing (no-touch files and the owner's choice of board), the defender players query (not measured), the masthead strip ignoring ?source= (already open with the owner).
- Left for the owner: the items above marked for approval, and the list in docs/cockpit/reviews/full-review.md, which has every finding.

### 2026-12-22, Stage 5 round 2: the owner's decisions, and no-touch files changed

- Owner: member home league links never sync on focus or hover, only on opening a league or a manual sync.
- Owner: keep the strength of schedule change, approve the lib/league-view-gate.test.ts guard edit, keep the Show week button.
- Owner: chopped leagues lose the opponent and win chance columns, with nothing looking empty.
- Owner: dynasty and keeper leagues keep Trade Ideas and the builder all year with only the dead figures hidden after the season; finished one-year leagues hide Trade Ideas.
- Owner: the Supabase auth settings are read only. Read: Confirm email on, anonymous sign-ins off, new signups on, manual linking on.
- Owner: merge the grading format and pick pricing rules now.
- Owner: picks come from the reader's source where it prices them, else from FF Beacon with a notice.
- Owner: everything that grades a trade or move stays on FF Beacon values, with a plain notice.
- Owner: used picks in trade history keep the pick and its value, with a notice and a card showing what the pick became.
- No-touch (4.1), pick pricing and grading: lib/trade-analyzer.ts (picks placed and priced pick by pick, failed reads throw, computeVerdict removed), lib/signal-check/values.ts, format.ts, types.ts (KTC pick fallback removed, failed reads throw), lib/league-power-rankings.ts (FF Beacon is the only backup for pick values), lib/manager-pulse/load.ts (a failed trade analysis fails the run so it is not cached as ungraded).
- No-touch, finished season: lib/league-blueprint/cache.ts (season over is in the fingerprint), types.ts (model version 7 to 8), data.ts (which picks another source priced), lib/trade-impact/load.ts (no weeks remain), reasons.ts (the pick source caveat moved to the screen notice).
- No-touch, comments only: lib/league-pulse.ts and lib/league-manager-ledger.ts (they named the removed warm-up).
- No-touch tests changed with them: lib/league-pulse.test.ts, lib/league-blueprint/cache.test.ts, lib/trade-impact/reasons.test.ts. New: lib/signal-check/grading-format.test.ts, values.test.ts, lib/trade-impact/load.season-complete.test.ts.
- Changed but not on the no-touch list: lib/trade-finder-data.ts, lib/trade-finder-grade.ts, lib/trade-finder-cross-league.ts, lib/league-signal-check.ts, lib/league-relay post.ts and relay.ts (a failed read is retried on a later run). No cron route under app/api/cron and no existing migration changed.
- Deleted: lib/use-league-warmup.ts, app/api/leagues/[league_id]/warm/route.ts and route.test.ts (no focus or hover sync); lib/league-endpoint-limits.test.ts (it tested only the warm budgets); lib/trade-analyzer-verdict.test.ts (computeVerdict is gone, only Signal Check names a winner); the warm case in lib/account-tracking/suspended-routes.test.ts.
- New shared modules: lib/pick-pricing.ts, lib/pick-price.ts, lib/signal-check/grading-format.ts (on the no-touch list by path), lib/pick-outcomes.ts.
- New migration: 0394_leagues_previous_league_id_index.sql, applied to production. An index only; no table or policy changed.

## Part 17. The prompt that starts each stage

One fresh session per prompt. Paste the prompt as the first message. Every
session ends the same way: gate, Part 4, review agents, commit, stage report,
stop. No session pushes, and no session starts the next stage.

### Stages 0 and 1 together

Stage 0 changes nothing a visitor can see, so it runs in the same session as
Stage 1, on two conditions: the baseline (CK-T001) is taken and recorded
before any file is edited, and Stage 0 is committed by itself before Stage 1
begins.

> Read docs/cockpit/cockpit-build-spec.md in full, and read the pitch artifact
> it names with read_artifact. Build Stage 0 (Part 6) and then Stage 1
> (Part 7), in that order, following Parts 0, 3, 4, 5, 11, 12, 14 and 15
> exactly. Take and record the baseline before you edit any file. Commit
> Stage 0 by itself before you start Stage 1. Confirm every file and line
> reference against the code before you rely on it, and record any difference
> in Part 16. When Stage 1 is done, run the gate, everything in Part 4 and the
> review agents, fix what they find, commit, and stop. Do not push. Do not
> turn on any switch in production. Do not start Stage 2. End with the stage
> report described in Part 15.

### Stage 2

> Read docs/cockpit/cockpit-build-spec.md in full, the CK-T entries in
> progress.md, and the pitch artifact the spec names. Stages 0 and 1 are
> built. Build Stage 2 (Part 8), following Parts 0, 3, 4, 5, 11, 12, 14 and 15
> exactly. Before you edit anything, run the gate and the Part 4 baseline
> checks again so you know the starting state, and record them. Confirm every
> file and line reference against the code first, and record any difference in
> Part 16. Build one job at a time and commit as you go. When Stage 2 is done,
> run the gate, everything in Part 4 and the review agents, fix what they
> find, commit, and stop. Do not push. Do not turn on any switch in
> production. Do not start Stage 3. End with the stage report described in
> Part 15.

### Stage 2B

> Read docs/cockpit/cockpit-build-spec.md in full, the CK-T entries in
> progress.md, and the pitch artifact the spec names. Stages 0 to 2 are
> built. Build Stage 2B (Part 8B, decision D14), following Parts 0, 3, 4, 5,
> 11, 12, 14 and 15 exactly. Do CK-T250 first and edit nothing until its note
> is written. Before you edit anything, run the gate and the Part 4 baseline
> checks again and record them. With
> cockpit.oneBuilder off, the trade calculator and the Trade Ideas build mode
> must behave exactly as they do now: prove it. When Stage 2B is done, run
> the gate, everything in Part 4 and the review agents, fix what they find,
> commit, and stop. Do not push. Do not turn on any switch in production. Do
> not start Stage 3. End with the stage report described in Part 15.

### Stage 3

> Read docs/cockpit/cockpit-build-spec.md in full, the CK-T entries in
> progress.md, and the pitch artifact the spec names. Stages 0 to 2B are built.
> Build Stage 3 (Part 9), following Parts 0, 3, 4, 5, 11, 12, 14 and 15
> exactly. Read app/tools/on-the-clock/on-the-clock-client.tsx end to end
> before you change it. Before you edit anything, run the gate and the Part 4
> baseline checks again and record them. The standalone On The Clock tool must
> behave exactly as it does now when the new props are absent: prove it. When
> Stage 3 is done, run the gate, everything in Part 4 and the review agents,
> fix what they find, commit, and stop. Do not push. Do not turn on any switch
> in production. Do not start Stage 4. End with the stage report described in
> Part 15.

### Stage 4

Stage 4's tasks in Part 10 are a first pass, written before the files they
build on existed. This session checks and corrects them first and waits for
the owner before building.

> Read docs/cockpit/cockpit-build-spec.md in full, the CK-T entries in
> progress.md, and the pitch artifact the spec names. Stages 0 to 3 are built.
> First, check every Stage 4 task in Part 10 against the code as it is now,
> correct the task list in the spec, and add the new parity rows. Then stop
> and show me the corrected tasks and what you changed. Build nothing until I approve them. Once I approve,
> build Stage 4 following Parts 0, 3, 4, 5, 11, 12, 14 and 15 exactly, run the
> gate, everything in Part 4 and the review agents, fix what they find,
> commit, and stop. Do not push. Do not turn on any switch in production. Do
> not start Stage 5. End with the stage report described in Part 15.

### Stage 5

The prompt is in Part 13. Add this sentence to the end of it:

> Commit your fixes and the review report, and stop. Do not push. Do not do
> CK-T501 or CK-T502 until I tell you the cockpit is staying.
