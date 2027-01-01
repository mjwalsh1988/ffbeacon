# Mock draft design spec 2: share card, entry points, grading scale

Written 2026-12-31. Covers owner decisions 1, 1a, 2 and 7 in plan section 21.4.
Where this differs from design-spec.md sections 14 and 16, this one wins.

Rules for every part: theme tokens only, both editions, zero corner radius, rules
in place of cards, no gradient outside the logo, 44 px targets, nothing hidden on a
phone, every figure one real text node, a null value in words, plain ASCII copy,
times through lib/datetime.ts. "Off" means the mock draft switch
(`feature.enabled`) is off.

Checked for this spec: the code named below, 33 stored On The Clock grade sets (read
only), and a simulation of 160 mock drafts with made-up players. Nothing here has been
built.

---

# Part A. The public draft card

## A1. What a drafter gets

After a draft finishes, each drafter can switch on a public card for their own team.
That makes one address anyone can open with no account. The page shows the card and
the same content as text. Switching it off kills the address for good. Switching it
on again makes a new address.

The card shows:
- the name the drafter typed for the card
- the grade, and place among the teams
- awards the team won
- the team's steals
- the best starters as player cards, then the full starting lineup
- format, number of teams and rounds, value source display name, finish date

It never shows the room name, room code, another team's name, the drafter's account
name, or anything that says a member rather than the computer ran another team.

## A2. Awards and steals

### Where each comes from

| Item | Source | Stored today |
|---|---|---|
| Grade, place | `results.grades[].score`, `.rank` | yes |
| Starting lineup | `buildTeamRoster(lineup, picks)` in `lib/mock-draft/roster.ts` | yes, from picks |
| Projected points a week | `results.lineups[].points` | yes |
| Awards | On The Clock `computeDraftAwards` | NO, must be added |
| Steals | `computePickSurplus`, one row per pick | NO, only one best pick per team |

The player pool is deleted once results are stored, so awards and steals must be
worked out inside `computeDraftResults` and stored. They cannot be added later.

### Awards: use the On The Clock engine

Call `computeDraftAwards` (`lib/on-the-clock/awards.ts`) once in `computeDraftResults`
with the values already there. Do not write a second set of award rules.

- `rollups`: the ones already built, but with `rank` filled in by total value, highest
  first. Today it is 0 for every team, and the Long Game award reads it.
- `transactions: []`, `tradeContext: null`, `avatarByRosterId: {}`
- `picks: shaped`, `board`, `isDynasty: true`
- `pulseTeams: []` when `noProjections`, otherwise `pulse.teams`
- `adpBySleeperId: {}` (the engine takes it but prices from `board`)
- `draftSettings`: `teams`, `rounds` and the slot counts of the room's lineup
- `settings`: the full On The Clock settings. `finish-room.ts` already reads them, so
  change the input field `gradeSettings` to `settings: OnTheClockSettings`.

Only awards a person would be glad to share are stored, in this order:

1. `best-drafter`, The North Star Award: most value over the usual price of their picks
2. `steal-of-draft`, The Steal of the Draft: the one pick furthest over its usual price
3. `best-starting-lineup`, The Full Signal Award: most projected points a week
4. `long-game`, The Long Game Award: owns far more value than it starts
5. `round-steals`, The Bargain Bin Award: most rounds won
6. `late-round-haul`, The Deep Cuts Award: best late round picks
7. `scarcity-read`, The Cliff Edge Award: best read on a thinning position
8. `most-reliable`, The Sure Thing Award: starters beat their projections most often
9. `iron-man`, The Iron Man Award: starters most likely to play
10. `most-balanced`, The Even Keel Award: no weak position

Never stored: worst drafter, biggest reach, dead air, glass cannon, two stars, empty
Sunday, uphill, contrarian and the two trade awards. A pending award is dropped. A tie
is stored once per winning seat. First place in the grades is shown as the place, not
as an award.

Titles, categories and metric text come from the engine as written. The engine's metric
for the steal names a pick number like 37; the card prints the short number instead
(A5), from the stored pick.

### Steals: one definition

A steal is a player pick whose stored surplus is 350 or more. Surplus is the FF Beacon
value of the player minus what that pick number usually costs, as `computePickSurplus`
returns it. 350 is `MARKET_REFERENCE` in `lib/on-the-clock/draft-grade.ts`, the figure
the grade already treats as an excellent pick. Export that constant and use it, so the
two cannot drift.

Keep each team's three largest, largest first; ties go to the earlier pick. Rookie picks
have no draft position data, so they are never steals.

### New stored fields

In `lib/mock-draft/draft-results.ts`:

```ts
export const RESULTS_VERSION = 2;

export interface StoredAward {
  id: AwardId;
  seat: number;
  title: string;
  category: string;
  /** The engine's metric text. */
  metric: string | null;
}

export interface StoredSteal {
  seat: number;
  pickNo: number;
  playerId: string;
  playerName: string;
  position: string | null;
  /** Rounded. value minus marketValue, rounded once, from the engine. */
  surplus: number;
}

// on DraftResults
awards: StoredAward[] | null;   // null: could not be worked out
steals: StoredSteal[] | null;   // null: no draft position data
```

`[]` means none were won. `null` means unknown. The words differ (A5).

Reader: `readStoredResults` in `server/finish-room.ts` accepts version 1 and returns it
with `awards: null, steals: null`, and still throws on anything else. On 2026-12-31 there
are no finished rooms, so version 1 rows can only come from testing before this ships.
`resultsVersion` becomes `1 | 2`.

`readRoomResults` passes both fields through. When On The Clock grades are off
(`gradesOff`), the card drops the grade and place; awards and steals stay.

## A3. Data model

One table. Take the next free migration number (0475 when this was written):
`supabase/migrations/0475_mock_draft_shares.sql`.

```sql
-- Public draft cards: one row for each team whose drafter switched sharing on.
--
-- Access matrix
--   mock_draft_shares   anon: none   authenticated: none   service_role: all
--
-- The public reads a card only through the server, by the random token. The token is
-- not made from the room, the seat or the account. No row means not shared.

create table public.mock_draft_shares (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null,
  seat integer not null,
  member_id uuid not null references auth.users (id) on delete cascade,
  token text not null unique check (token ~ '^[0-9a-f]{32}$'),
  shown_name text not null
    check (char_length(shown_name) between 1 and 30 and shown_name = btrim(shown_name)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (room_id, seat),
  foreign key (room_id, seat)
    references public.mock_draft_seats (room_id, seat) on delete cascade
);

create index mock_draft_shares_member_id_idx on public.mock_draft_shares (member_id);

alter table public.mock_draft_shares enable row level security;
revoke all on public.mock_draft_shares from public, anon, authenticated;
grant all on public.mock_draft_shares to service_role;

create policy mock_draft_shares_service_role_all on public.mock_draft_shares
  for all to service_role using (true) with check (true);

create trigger mock_draft_shares_set_updated_at
  before update on public.mock_draft_shares
  for each row execute function public.set_updated_at();
```

Also copy the hidden character check from 0474 (`mock_draft_messages_body_hidden_check`)
onto `shown_name`. Then regenerate `lib/database.types.ts`. After applying, confirm the
policy in `pg_policies` and that anon and authenticated can neither read nor write.

- Token: `randomBytes(16).toString("hex")` on the server, 128 bits.
- Switching off deletes the row. Nothing remembers the old token.
- Deleting an account, a room or a seat deletes the card.

## A4. Server code

`lib/mock-draft/server/share-card.ts`, `server-only`:

```ts
export const SHARE_TOKEN = /^[0-9a-f]{32}$/;

/** The owner's own card, for the results page. */
readMyShare(caller, code): Promise<RoomResult<{ token: string; shownName: string } | null>>
/** On. Keeps the token when a row is already there, and saves the name. */
turnOnShare(caller, code, shownName: unknown): Promise<RoomResult<{ token: string; shownName: string }>>
/** Off. Fine when there is no row. */
turnOffShare(caller, code): Promise<RoomResult<null>>
/** The public read. Null for every kind of "no". Throws when a read failed. */
readPublicCard(token: string): Promise<DraftCardData | null>
```

`turnOnShare`, in this order: input shape, switch on, signed in and not suspended,
`claimSlot("action", userId)`, `openRoom`, room finished, the caller's own seat looked up
by `member_id`, `checkName(shownName)`, write. The seat number is never taken from the
request. Two presses at once: insert with `on conflict (room_id, seat) do nothing`, read
the row back, then update the name.

`readPublicCard`, in this order:
1. token matches `SHARE_TOKEN`, before any database read
2. `getMockDraftSettings()`, uncached, switch on
3. the share row by token
4. the room is `complete` and has stored results
5. the seat's `member_id` still equals the row's `member_id`
6. the owner's account is not suspended (reuse the read behind `readerAccess`)

Any miss returns null. The page and both pictures turn null into the same 404. A thrown
read is a 503 for a picture and the error boundary for the page, never a 404 and never
an empty card.

If `shown_name` now contains a word on the blocked list, or the list cannot be read, the
card shows `Team {seat}`.

`DraftCardData` is a new exact shape in `lib/mock-draft/draft-card.ts` (pure), built by
`buildDraftCard(...)`:

```ts
export interface DraftCardData {
  name: string;
  teams: number;
  rounds: number;
  formatName: string;
  valueSourceName: string;
  finishedAt: string;
  grade: { letter: string; score: number; rank: number } | null;
  pointsPerWeek: number | null;
  awards: { title: string; category: string; metric: string | null }[] | null;
  steals: { playerId: string; pick: string; name: string; position: string | null; surplus: number }[] | null;
  starters: { slot: string; player: CardPlayer | null }[];
  bench: CardPlayer[];
  rookiePicks: { label: string; pick: string }[];
  featured: CardPlayer[];
}
export interface CardPlayer {
  playerId: string; name: string; position: string; nflTeam: string | null;
  pick: string; value: number | null; sleeperId: string | null; slug: string | null;
}
```

It must not carry room id, code, room name, seat number, member id, or other teams. A
test checks the exact key list, and that a room named "Secret Room" with other members
present leaves no trace in the JSON.

- `pick` is `shortPickNumber(pickNo, teams)`, such as "1.04".
- `featured` is the four starters with the highest saved value; a null value sorts last,
  ties go to the earlier pick.
- `CardPlayer.value` is the value saved with the pick, never a fresh one.
- `slug` and `sleeperId` come from `loadResultPlayers`, which moves to
  `lib/mock-draft/server/load-players.ts` so both routes can use it.

Actions, `app/mock-draft/[code]/results/share-actions.ts`: `turnOnShareAction(code, name)`
and `turnOffShareAction(code)`. Both return the room service's plain result.

## A5. The pictures

One component file, `components/mock-draft/share/draft-card-image.tsx`, exports
`DraftCardWide` and `DraftCardStory`. Both take
`{ card: DraftCardData; images: Record<string, string | null> }`.

Colors from `OG_COLORS` and `OG_POSITION_COLORS`, type from `lib/og/brand.tsx`, photos
from `loadRemoteImages` and `sleeperPlayerImageUrl` in `lib/og/assets.ts`, team marks
from `nflTeamLogoUrl` (Carolina on an ink tile, as the Game Plan card does). Night
edition always. Font weights 500 and 900 only. A photo that fails leaves a square in the
position color with the position letters; a picture never fails because a photo did.

### Player card (shared part, `DraftCardPlayer`)

The designed unit of the picture. A square-cornered panel on `OG_COLORS.wash` with a
6 px rule in the position color across the top.

- Photo square at the left, on `OG_COLORS.ground`, cut off at the panel's bottom edge
- NFL team mark, 34 px, top right
- Position tag: position color fill, 18 px, weight 900
- Name, 26 px weight 900, `fitText` to two lines, 18 px at least
- Pick, 20 px mono: `Pick 1.04`
- Value, 20 px mono: `7,412 value`, or `No market value`
- If the player is one of the team's steals: a lamp strip along the bottom, 28 px high,
  `onLamp` text: `Steal, 612 over the usual price`

### Wide, 1200 by 630 (`OG_SIZE`)

Padding 26 top and bottom, 44 left and right, so 1112 wide.

1. Brand row, 40 high: `OgBrandMark` size 32; at the right, 18 px mono muted,
   `Mock Draft Room`.
2. Header, 140 high, soft rule above. Left, 760 wide: lamp label 18 px
   `Dynasty startup mock draft`; name in Big Shoulders 900 through `fitText`, 64 down to
   34, two lines; muted facts line 20 px `12 teams, 20 rounds, {formatName}`. Right,
   336 wide, `OG_COLORS.violet` fill, `onViolet` text: label `Draft grade` 18 px; grade
   in words, Big Shoulders 900 through `fitText`, 84 down to 56, one line, in lamp; place
   24 px, `2nd of 12`.
3. Four player cards, 206 high, 266 wide, 16 apart. Photo 112.
4. Two columns, 100 high, soft rule above each. Left: label `Awards`, up to two awards,
   title 22 px weight 900 with the category in 18 px muted under it. Right: label
   `Best steals`, up to two: name 22 px, then mono 18 px `Pick 6.09, 540 over`. More than
   two adds one muted line, `and 1 more`.
5. Footer, 34 high, soft rule above, 18 px mono muted: left `Values from {source}`, right
   `ffbeacon.com/tools/mock-draft`.

Row gaps 12. The total is 620, which leaves 10 spare.

When there is nothing for a column:
- awards `[]`: the column is left out and steals take the full width with up to three
- steals `[]`: `No pick beat its usual price by 350 or more`
- steals `null`: `No draft position data for this draft`
- both empty or null: the strip becomes the lineup in one line of names
- no grade: the violet panel reads `No grade` at 56 px, with no place line

### Story, 1080 by 1920

The Game Plan has a tall picture, so this does too. Fixed height, so it fits a phone
story. Padding 56, so 968 wide.

1. Brand row, 72 high, mark 44, `Mock Draft Room` at the right, 24 px.
2. Letterhead, 296 high, `wash` fill, 32 inside. Label 24 px; name `fitText` 92 down to
   48, two lines, 560 wide; facts 26 px. Grade panel at the right, 312 wide, violet fill:
   label 24 px, grade `fitText` 104 down to 64, place 30 px.
3. Three player cards, 248 high, 312 wide, 16 apart. Photo 140.
4. `Starting lineup`, label 26 px with a rule, then rows of 48, at most ten: slot 80 wide
   mono 20 px muted, photo 40, name 26 px, `Pick 4.02` mono 20 px, value mono 22 px at
   the right. More than ten starters: the tenth row is `and 2 more starters`. Empty slot:
   `Empty`.
5. `Awards`, up to three rows of 62: title 28 px weight 900, metric 20 px muted.
6. `Best steals`, up to three rows of 62: name 28 px, then mono 22 px
   `Pick 6.09, 540 over the usual price`.
7. Footer, 72 high: `Values from {source}`, then `Run your own at
   ffbeacon.com/tools/mock-draft`.

Section gaps 22. A missing section gives its height to the gaps, spread evenly, so no
blank block is left at the bottom.

### Spoken description

`draftCardDescription(card)` in `lib/mock-draft/draft-card.ts`, sent in
`PICTURE_DESCRIPTION_HEADER`, 500 characters at most, cut at a whole item. Example:

> Fourth and Long, dynasty startup mock draft. Draft grade B plus, 2nd of 12. Awards: The
> Steal of the Draft. Best steal: Player Name at pick 6.09. Top starters: four names.

The same string is the `og:image` alt text and the picture's alt text on the page.

### Routes

| Address | File | Who |
|---|---|---|
| `/api/og/draft-card/[token]` | `app/api/og/draft-card/[token]/route.tsx` | anyone with the address |
| `/api/og/draft-card/[token]/story` | `app/api/og/draft-card/[token]/story/route.tsx` | anyone with the address |
| `/mock-draft/[code]/results/image` | the route there now | room members, as today |

The public two: `runtime = "nodejs"`, `force-dynamic`, `redirectToCanonical`,
`refuseOverPictureLimit`, then `readPublicCard`. `Cache-Control: private, no-store`, on
the 404 too, so a card switched off is gone at once. The member route keeps its access
rule and draws `DraftCardWide` with the same `buildDraftCard`; its old drawing code is
removed. Its name is the seat's team name, or `Team {seat}`. It gets `?size=story`.

## A6. The public page

`app/draft-card/[token]/page.tsx`, `force-dynamic`. It sits outside `/mock-draft/`
because `components/mobile-tab-bar.tsx` hides itself there. Any wrong, dead or switched
off address calls `notFound()`, the site's normal 404 with no special text.

Metadata: title `{name}: {grade in words}, mock draft`, or `{name}'s mock draft` with no
grade; description from `draftCardDescription`; `robots: { index: false, follow: true }`;
Open Graph and Twitter image the wide picture; `referrer: "no-referrer"` so other sites do
not get the address. Do not add it to the sitemap, the llms files or robots.txt.

Content, top to bottom, in `components/mock-draft/share/draft-card-page.tsx`:

1. Masthead. Kicker `Mock draft`. h1 the card name. Line: `Dynasty startup, 12 teams, 20
   rounds, {formatName}. Finished {date, Eastern}.`
2. `<dl>` with ruled cells: `Draft grade` / `B plus`; `Place` / `2nd of 12`;
   `Projected points a week` / `131.4`, or `No projections`. Two columns on a phone.
3. h2 `The card`. The wide picture as an `<img>`, full width, `width` and `height` set,
   alt from the description. Below it `ShareStrip` (A7).
4. h2 `Awards`. A list: title, category, metric. None: `This team did not win an award in
   this draft.` Null: `Awards were not worked out for this draft.`
5. h2 `Steals`, with `Picks where the player was worth at least 350 more than that pick
   usually costs.` List: player link, position, pick, `540 over the usual price`. None:
   `No pick beat its usual price by that much.` Null: `There was no draft position data
   for this draft.`
6. h2 `Starting lineup`. A real `<table>`, caption `Starting lineup of {name}`, columns
   Spot, Player, Position, NFL team, Pick, Value. Row header is Player.
7. h2 `Bench`, the same columns without Spot. h2 `Rookie picks` as a list, only when
   there are any.
8. `Values are from {source} on the day of the draft.`
9. A closing block, `ss-btn ss-btn-violet`: heading `Run your own mock draft`, line `Free
   with an account. The computer drafts for any team nobody takes.`, button `Start a mock
   draft` to `/tools/mock-draft`.

On a phone each table row becomes two lines: spot, player and value on the first,
position, NFL team and pick on the second. It stays a table to a screen reader. No column
is dropped.

Player names link to the player page when there is a slug, and are plain text otherwise.

## A7. The control on the results page

`components/mock-draft/share/share-card-control.tsx`, a client component, in place of the
`ShareStrip` at the end of `results-view.tsx` for a member with a seat. Watchers keep what
they have now.

Props: `{ code: string; defaultName: string; initial: { token: string; shownName: string }
| null; imageHref: string; imageDescription: string }`. `defaultName` is the seat's team
name, or `Team {seat}`. Never the account name.

Section `aria-labelledby`, h2 `Share your draft`.

1. Copy image, always there and private: the current button, with a second for the tall
   picture. Helper: `Copy a picture of your draft. This works with public sharing off.`
2. Ruled row with the switch:
   - `<label htmlFor>`: `Public draft card`
   - description, tied by `aria-describedby`: `Makes a page anyone can open with the link,
     with no account. It shows the name below, your grade, awards, steals and players. It
     does not show this room or anyone else in it.`
   - `<button role="switch" aria-checked>`, copied from
     `app/my-beacon/rankings/[boardId]/mock-draft-offer-panel.tsx`, 44 px target, never
     `disabled`; `aria-disabled` while saving.
3. Text field, always visible: label `Name on the card`, `maxLength` 30, prefilled.
   Helper: `People with the link see this name.` While the card is on, a `Save name`
   button (`ss-btn ss-btn-outline`) sits beside it.
4. When on, below the row: the address as a real link, `Open your card`; `Copy link`
   (`CopyLinkButton`); `Copy image`; `Copy tall image`. All 44 px.
5. One visible `role="status"` line:
   - on: `Public card is on. Anyone with the link can open it.`
   - off: `Public card is off. The old link no longer works.`
   - name saved: `Name saved.`
   - refused name: `That name cannot be used. Pick another.`
   - failed: `That did not save. Try again.` The switch goes back.
6. Under the switch while on: `Turning this off ends the link. Pictures people already
   saved or posted stay where they are.`

Focus stays on the switch in both directions. No dialog on switching off, because it can
be switched on again.

The public page uses `ShareStrip` with id `draft-card-share`, heading `Share this card`,
helper `Copy the picture, or the link to this page.`

---

# Part B. Entry points

## B1. Into the tools system

The mock draft becomes a normal entry, and one helper hides it while off.

New pure file `lib/listed-tools.ts`:

```ts
export const MOCK_DRAFT_HREF = "/tools/mock-draft";
/** Drops the mock draft while its switch is off. Order is kept. */
export function listedTools<T extends { href: string }>(tools: readonly T[], mockDraft: boolean): T[]
```

Add the tool, right after On The Clock in every order:

| File | What |
|---|---|
| `lib/site.ts` `TOOLS_NAV` | label `Mock Draft`, description `Live dynasty startup drafts` |
| `lib/site.ts` `SEARCHABLE_TOOLS` | also match: mock, mock draft, startup, practice draft |
| `lib/tools-catalog.ts` `ToolHref`, `TOOL_CATALOG` | the text now in `MOCK_DRAFT_LISTING` |
| `lib/site-layout/default-settings.ts` | tool orders and `homepage.cards` |
| `app/page.tsx` `TOOL_CARD_CONTENT` | home card, below |
| `app/tools/page.tsx`, `lib/nav-tree.ts` `TOOL_ICONS` | `Users` |

Home card: title `Mock Draft Room`; description `Run a dynasty startup draft with friends
in a live room. The computer drafts for any team nobody takes.`; cta `Start a mock draft`;
icon `Users`; badge `new-tool`; highlight `cyan`; width 1.

Every reader of those lists passes through `listedTools(list, await isMockDraftListed())`:

- header menu and sidebar (`lib/nav-tree.ts`; both callers already pass the flag)
- footer: `SiteFooterWithLayout` in `components/site-footer.tsx` reads the flag
- search: `components/site-search.tsx` is a client component, so its server parent passes
  `mockDraft: boolean`
- `/tools`, home cards, the tool count in `app/about/page.tsx`
- `lib/llms/llms-txt.ts`, `lib/llms/llms-full-txt.ts`, `lib/sitemap/sections.ts`

Then delete `lib/mock-draft/listing.ts` and its test.

Site layout settings: raise the cache key from `shape-5` to `shape-6`. `mergeSiteLayout`
already adds a new tool at the end of a saved order, so on release open the admin layout
form once and move it after On The Clock. The admin form always lists the tool, because
`validateSiteLayout` needs every tool; its row says `Hidden on the site while mock drafts
are off`. Update `lib/site-layout/parse.test.ts` `SHIPPED_ORDER` with a dated line.

Test, `lib/listed-tools.test.ts` plus one render test per surface: with the flag off no
surface contains `/tools/mock-draft`; with it on each has it exactly once, after On The
Clock.

## B2. The bar

The League Pulse bars (`components/league-blueprint/blueprint-cta.tsx` and three like it)
share a look but no component, so this adds one with the same look.

`components/mock-draft/mock-draft-bar.tsx`, a server component:

```ts
export async function MockDraftBar(props: {
  placement: MockDraftBarPlacement;      // picks the copy, and makes the ids
  headingLevel?: "h2" | "h3";            // h2
  thin?: boolean;                        // home page only
  className?: string;
}): Promise<ReactElement | null>
```

It returns null when `isMockDraftListed()` is false. Copy lives in
`lib/mock-draft/bar-copy.ts` as `Record<MockDraftBarPlacement, { kicker; heading; line;
button }>`, so one test can read all of it.

Standard bar:
- `<section aria-labelledby>`, `border-t border-line py-6`
- grid `gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center`
- `ss-kicker`, then the heading `mt-2 text-[18px] font-bold leading-snug tracking-tight
  text-ink`, then the line `mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted`
- link `ss-btn ss-btn-violet min-h-11 w-full shrink-0 sm:w-auto` with an `aria-hidden`
  `ArrowRight`, always to `/tools/mock-draft`

Thin bar, home page only: `border-y border-line bg-violet text-on-violet` (use the token
names in `tailwind.config.ts`), `py-3`, inside the page container. Kicker in lamp, heading
in `ss-display text-[24px] sm:text-[28px]`, line `text-sm` in the full on-violet ink, never
muted, for contrast. Button in lamp fill with on-lamp text. One row from `lg`, stacked
below that. Check 4.5 to 1 in both editions. It has no close button.

## B3. Where, and the exact copy

One bar per page at most. The kicker is `Mock drafts` everywhere.

| Placement | Page and position |
|---|---|
| `home` (thin) | `app/page.tsx`, between `Hero` and `HomeGamePlanStrip` |
| `my-signal` | `components/cockpit/cockpit-home.tsx`, after the "No league needed" section, before `PlusCockpitLine` |
| `on-the-clock` | `app/tools/on-the-clock/page.tsx`, after `FeatureList` |
| `custom-rankings` | `app/tools/custom-rankings/page.tsx`, before `Written` |
| `manager-pulse` | `app/tools/manager-pulse/page.tsx`, before `WrittenSections`, only on the tool's own page and not on a report |
| `trade-calculator` | `app/tools/trade-calculator/page.tsx`, after `WrittenSections` |
| `draft-tracker` | `app/my-beacon/draft-tracker/page.tsx`, after `SavedDraftsList` |
| `rankings` | `app/rankings/page.tsx`, last in the page body |
| `guide-dynasty` | `app/guides/dynasty-strategy/page.tsx`, after the startup section's On The Clock `TryIt` |
| `guide-superflex` | `app/guides/superflex-strategy/page.tsx`, before `ClosingSection` |
| `guide-draft` | `app/guides/fantasy-football-draft-guide/page.tsx`, before `Closing` |
| `guide-rookie` | `app/guides/dynasty-rookie-draft/page.tsx`, after the Questions section |

"My Signal" is the signed-in home at `/`. A signed-in reader sees that bar and a signed-out
reader sees the thin one, never both. `/my-beacon` is the account dashboard: add one normal
quick action tile there, label `Mock Draft Room`, line `Practice a startup draft`, and no
bar.

No bar on: League Pulse and pages of a league (they carry the Game Plan and review bars),
player pages, games, checkout, account pages, a live draft, or the mock draft's own pages.
The Draft Room button in design-spec.md section 16 is dropped, because it relied on setup
from a league (decision 5).

Copy, heading / line / button:

- `home`: `Get ready for your 2027 dynasty startup` / `Draft a full dynasty roster with
  friends or against the computer. Redraft and rookie drafts are coming soon.` / `Start a
  mock draft`
- `my-signal`: `Practice your next startup draft` / `Open a room, send friends the link,
  and the computer drafts for every team left over. Each team gets a grade at the end.` /
  `Start a mock draft`
- `on-the-clock`: `Practice before the real draft` / `The Mock Draft Room runs a dynasty
  startup draft on a clock, and grades it on the same scale you see here.` / `Start a mock
  draft`
- `custom-rankings`: `Try your plan in a draft` / `Ranking players is one half of the work.
  A mock draft shows you who is still there at your pick.` / `Open the Mock Draft Room`
- `manager-pulse`: `Now see how you draft` / `Run a dynasty startup draft and get a grade
  with the reasons behind it.` / `Start a mock draft`
- `trade-calculator`: `Starting a new dynasty league?` / `Practice the startup draft first.
  The values in the room are the ones used here.` / `Start a mock draft`
- `draft-tracker`: `No draft to track yet?` / `Run a practice startup draft with friends or
  against the computer.` / `Start a mock draft`
- `rankings`: `Put these rankings to work` / `Draft a dynasty team in a live room where
  other people want the same players.` / `Start a mock draft`
- `guide-dynasty`: `Draft a startup today` / `Pick a lane, build a core and see the grade.
  It costs nothing and no league is on the line.` / `Start a mock draft`
- `guide-superflex`: `See how fast quarterbacks go` / `Set a mock draft to superflex and
  watch the first two rounds.` / `Start a superflex mock draft`
- `guide-draft`: `Practice with a clock running` / `The Mock Draft Room is for dynasty
  startup drafts today. Redraft is coming soon.` / `Open the Mock Draft Room`
- `guide-rookie`: `Joining a new league this year?` / `Its first draft is a startup, where
  every player is available. Practice one now. Rookie drafts are coming soon.` / `Start a
  mock draft`

Two of these ask a question in the heading. That is a fact about the reader's situation
with the answer on the next line; if the lead prefers none, use `For a new dynasty league`
and `Nothing to track yet`.

Before release confirm that three claims are still true: the trade calculator and the room
use the same default values, the room offers superflex, and a room is free with an account.

The year sits in one constant, `STARTUP_SEASON = 2027`, at the top of `bar-copy.ts`, with a
comment saying a person changes it.

## B4. Switch and caches

Every bar and list reads `isMockDraftListed()`, tagged `MOCK_DRAFT_LISTED_CACHE_TAG`. The
save action in `app/admin/mock-draft/actions.ts` already revalidates that tag, and a
prerendered page that read it (the guides, about) is refreshed with it. The action's
`revalidatePath` calls for the llms files and the sitemap stay. Test: the action
revalidates the tag, and no bar or list file reads the switch any other way.

`isMockDraftListed` is for listings only. The card, its pictures and its actions use
`getMockDraftSettings()`, uncached.

---

# Part C. One grading system, one scale

Owner rule 1a: On The Clock and mock drafts use one shared code path and one scale, and
never show different grades for the same inputs.

## C1. What is shared today, and what is not

Shared already: `computeDraftGrades`, `letterFor` and `GRADE_VERSION` in
`lib/on-the-clock/draft-grade.ts`; `computePickSurplus` and `buildMarketCurve` in
`surplus.ts`; the lineup engine in `draft-pulse.ts`; the grade weights, read from the same
On The Clock settings row. So the letters already come from one scale.

Not shared:

| What | On The Clock | Mock draft |
|---|---|---|
| Putting the inputs together | three copies: `on-the-clock-client.tsx` about line 3044, `draft-snapshot.ts` about line 632, `scripts/repair-draft-snapshot-grades.ts` | a fourth copy, `lib/mock-draft/draft-results.ts` |
| Grade as shown | `B-` in type, and again in a sentence | `B minus` in words |
| Review text | opens `B-, 3rd of 12` | the opening is rewritten into words afterwards |
| Scale explanation | "Curved against the 11 other drafts in this room" | "An average team scores about 50 out of 100, which is a D plus." |
| Trades part | counted | weight 0, nobody trades |
| Future part | counted | weight 0 when no rookie pick has a value |
| Weakest spot | named | not named, because a kicker always scores least |
| Stored letters | frozen in the snapshot | frozen in the room |

The trades, future and weakest spot rows are differences of input, not of grading, and
stay. The rest goes.

## C2. The shared module

New folder `lib/draft-grading/`:

`scale.ts`, pure, tiny, safe in the browser:

```ts
export const GRADE_SCALE: readonly { letter: string; from: number }[];
export function letterFor(score: number): string;
/** "B minus". Moves here from lib/mock-draft/grade-words.ts, which re-exports it. */
export function gradeWords(letter: string): string;
export const AVERAGE_TEAM_SENTENCE: string;
/** A stored grade with the letter and review opening its score gives today. */
export function withCurrentLetter<T extends { score: number; letter: string; review: string }>(grade: T): T;
```

`grade-draft.ts`, pure, the only caller of `computeDraftGrades`:

```ts
export function gradeDraft(input: {
  rollups: TeamRollup[];
  pulse: { teams: DraftPulseTeam[]; slotCount: number };
  picks: ShapedPick[];
  board: RankedPlayer[];
  tradeMarginByRoster: Map<number, TradeMargin>;   // the type tradeMarginsFor returns
  isDynasty: boolean;
  settings: GradeSettings;
  inProgress: boolean;
}): { grades: DraftGrade[]; surpluses: PickSurplus[] };
```

It builds both value maps from `board`, the market curve, the surpluses, then the grades.
The mock draft uses `surpluses` for its steals, so they are never worked out twice.

Callers, all four: the live room (through `heavy-engines.ts`, which exports `gradeDraft` in
place of `computeDraftGrades`, so the code still loads only when needed), the snapshot
finalizer, the repair script, and `computeDraftResults`. Check that the live room and the
snapshot pass the same slot count for the same draft.

In `lib/on-the-clock/draft-grade.ts`:
- delete the local `letterFor`; import it from `scale.ts`
- take the letter from the rounded score, `letterFor(round(composite, 1))`, so a stored
  score always gives back its own letter
- `buildReview` opens with `gradeWords(letter)`; delete the rewrite in `draft-results.ts`
- `GRADE_VERSION = 2`
- export `MARKET_REFERENCE` for steals (A2)

## C3. The scale

| Grade | From | Before |
|---|---|---|
| A plus | 93 | 93 |
| A | 88 | 88 |
| A minus | 83 | 83 |
| B plus | 78 | 78 |
| B | 73 | 73 |
| B minus | 68 | 68 |
| C plus | 63 | 63 |
| C | 48 | 58 |
| C minus | 42 | 53 |
| D plus | 36 | 48 |
| D | 29 | 43 |
| D minus | 20 | 38 |
| F | under 20 | under 38 |

How it was reached. Every part of the grade puts an average team at 50, then blends in a
quarter of a fixed yardstick that lifts most real teams. So "average" sits between 50 and
about 62, depending on which parts have data:

- market data only: exactly 50
- 300 real startup teams in 25 drafts: mean 60.2, median 60.0
- 92 real rookie draft teams in 8 drafts: mean 58.2, median 57.6
- 1,920 simulated mock draft teams: medians 56.6 to 62.5

The C band, 48 up to 63, holds all of those. C plus and higher do not move, so nobody's
good grade gets easier and a high grade keeps its worth. The lower grades are spread
through the space below 48, and F starts under 20, past almost every real team.

Result, by applying the table to stored and simulated scores:

| | F before | F after | C after |
|---|---|---|---|
| Real drafts, 392 teams | 27 | 1 | 155 (40%) |
| Simulated, rookie picks off, 960 teams | 191 | 3 | 179 (19%) |
| Simulated, rookie picks on, 960 teams | 110 | 0 | 295 (31%) |

Real drafts after the change: A plus 6, A or A minus 24, B grades 71, C plus 53, C 155,
C minus 42, D grades 40, F 1.

Known limit: the simulation had no projections. When a pool has no draft position data and
no projections, only the rookie pick part is left, scores run from about 3 to 85, and F is
common (about 3 in 10 teams). Normal pools have that data, so the builder should log a
warning when a finished room has none, and not bend the scale for it.

The score itself does not change, only the letter it gets. Place in the room does not
change.

## C4. Words shown

One sentence for both features, `AVERAGE_TEAM_SENTENCE`:
`An average team scores between about 50 and 60 out of 100, which is a C.`

- `components/mock-draft/results/grade-list.tsx` line 144: use it.
- `app/tools/on-the-clock/draft-grades.tsx` intro: add it after the "Curved against"
  sentence.
- Both show grades in words through `gradeWords`. On The Clock's large letter has room for
  one or two characters, so it needs the two-line treatment `results-view.tsx` uses.

## C5. Every place the shown grade changes

On The Clock:
- `app/tools/on-the-clock/draft-grades.tsx`: the large grade, the summary sentence, the
  review. Today the grade is drawn twice, once hidden from screen readers. Make the large
  one real text and shorten the sentence to `62 out of 100, 3rd of 12 in this draft.`
- `app/tools/on-the-clock/draft-complete.tsx`: "Your draft grade" and "The read on your
  draft"
- `buildRecapText` in `lib/on-the-clock/draft-recap.ts`: the text copied to league chat;
  use words

Mock drafts:
- `results-view.tsx`: the large grade and the copied text recap
- `grade-list.tsx`: every team
- the member picture, the new card, its two pictures and its page

No change needed: no On The Clock share image or social picture prints a grade (searched
for `.letter` across app, components and lib). Manager Pulse shows the stored score as a
number, not a letter. Game Plan and Blueprint grades are a separate scale out of 10. The On
The Clock admin page explains the blend, not the letters.

## C6. Stored grades: old and new letters never mix

33 On The Clock snapshots hold old letters. Do not rebuild them: that would price old drafts
at other values. Do not rewrite the rows either. The stored score is the record, and the
letter is worked out from it whenever a stored grade is read:

- `rowToPayload` in `lib/on-the-clock/draft-snapshot.ts` maps `grades` through
  `withCurrentLetter`. It is the only place a stored On The Clock letter is read for
  display.
- `readStoredResults` in `lib/mock-draft/server/finish-room.ts` does the same.

`withCurrentLetter` sets `letter = letterFor(score)` and swaps the opening of the review,
in either stored style (`B-,`, `B minus,`, or followed by ` so far`), for
`gradeWords(letter)`. The rest of the review is left alone. A review that opens some other
way is returned untouched.

So a live room, an old snapshot, a new snapshot and a mock draft all use one scale from the
moment of release, and a later change of scale needs no backfill. Update the header comment
in `draft-snapshot.ts`: awards and scores are frozen, the letter is read off the current
scale.

After release, a tab left open keeps old code until it is reloaded. Nothing else can hold an
old letter: the snapshot API already answers `private, no-store`.

## C7. Tests

`lib/draft-grading/guard.test.ts`, the proof the owner asked for:
1. Reads every source file under `app`, `components`, `lib` and `scripts`, tests left out.
   `computeDraftGrades(` is called only in `lib/draft-grading/grade-draft.ts`.
2. `on-the-clock-client.tsx`, `draft-snapshot.ts`, the repair script and
   `lib/mock-draft/draft-results.ts` each call `gradeDraft`.
3. `function letterFor` and `function gradeWords` are each defined once, in `scale.ts`.
   The threshold list appears in no other file.
4. Same inputs, same answer: one fixture draft with no trades and no rookie picks goes
   through `computeDraftResults` and through `gradeDraft` as the snapshot builds it. Score,
   letter and rank match for every team.

`lib/draft-grading/scale.test.ts`: every threshold and the value 0.1 below it; 50 and 60 are
both C; the scale strictly falls; `withCurrentLetter` on all stored review styles, and twice
gives the same as once.

Change with it: `lib/on-the-clock/draft-intel.test.ts` lines 387 to 392 (all four values
still pass) and `components/mock-draft/results/grade-list.test.tsx` lines 70 and 71, where 50
becomes `C`.

---

# Build tasks

No two tasks running at the same time share a file. Tasks 1, 2 and 3 can start together.

| Task | After | Owns |
|---|---|---|
| 1. Shared grading and stored awards | none | `lib/draft-grading/*`; `lib/on-the-clock/draft-grade.ts`, `draft-snapshot.ts`, `heavy-engines.ts`, `draft-recap.ts`, `draft-intel.test.ts`; `app/tools/on-the-clock/on-the-clock-client.tsx`, `draft-grades.tsx`, `draft-complete.tsx`; `scripts/repair-draft-snapshot-grades.ts`; `lib/mock-draft/draft-results.ts`, `grade-words.ts`, `server/finish-room.ts`, `server/read-results.ts`; `components/mock-draft/results/grade-list.tsx`; tests of these |
| 2. Tools registry | none | `lib/listed-tools.ts`, `lib/site.ts`, `lib/tools-catalog.ts`, `lib/nav-tree.ts`, `lib/site-layout/*`, `lib/llms/*`, `lib/sitemap/sections.ts`, `lib/mock-draft/listing.ts` (deleted), `components/site-footer.tsx`, `components/site-search.tsx`, `components/site-header-controls.tsx`, `app/tools/page.tsx`, `app/about/page.tsx`, the admin layout form, `app/page.tsx` (home card only); tests of these |
| 3. Share table | none | the migration, `lib/database.types.ts` |
| 4. Bars | 2 | `components/mock-draft/mock-draft-bar.tsx`, `lib/mock-draft/bar-copy.ts`, `app/page.tsx` (thin bar), `components/cockpit/cockpit-home.tsx`, `app/my-beacon/page.tsx`, and the tool, rankings and guide `page.tsx` files in B3; tests of these |
| 5. Share card server | 1, 3 | `lib/mock-draft/draft-card.ts`, `lib/mock-draft/server/share-card.ts`, `lib/mock-draft/server/load-players.ts` (moved from the results folder), `app/mock-draft/[code]/results/share-actions.ts`; tests of these |
| 6. Pictures | 5 | `components/mock-draft/share/draft-card-image.tsx`, `app/api/og/draft-card/**`, `app/mock-draft/[code]/results/image/route.tsx`; tests of these |
| 7. Public page and control | 5 | `components/mock-draft/share/draft-card-page.tsx`, `share-card-control.tsx`, `app/draft-card/[token]/page.tsx`, `components/mock-draft/results/results-view.tsx`, `app/mock-draft/[code]/results/page.tsx`; tests of these |

Tasks 6 and 7 can run together. Task 7 needs only the picture addresses, which are fixed
above. Task 1 is the largest; if it is split, do the grading first and the stored awards
after, because both change `draft-results.ts`.

Task 1 must ship before the first real mock draft finishes, or that draft will have no awards
or steals.

Reviews: grading (task 1), security (tasks 3 and 5, with the A4 order and the A5 cache
header), accessibility (tasks 4, 6 and 7). Browser check once, at the end: both editions, 360
px wide, a card with every section, a card with nothing but a lineup, 16 teams, a 30
character name, and switch off then open the old address, page and both pictures.

For the lead:
- The terms sentences (decision 3) were written before public cards. Check that they cover a
  page a member makes public.
- Staff have no button to take down one card. Deleting its row works, and the main switch
  stops all of them. A button would be a later task.
