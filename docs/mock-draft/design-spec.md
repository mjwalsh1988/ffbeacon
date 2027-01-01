# Mock draft rooms: design specification

Builders work from this file. It turns plan sections 5, 6, 10, 11.5, 12, 13
and 14 into exact markup, looks, behavior and copy. Plan 12.13 wins over the
value column; plan 12.18 sets the wording. Copy in double quotes is final: use
it as written. `{x}` is a live value. File owners are in section 20, data the
types still lack in section 21, and the order to build in, in section 23.

## 0. Rules every screen shares

### 0.1 Tokens

- Colors: `ground`, `wash`, `field`, `on-field`, `ink`, `ink-muted`,
  `ink-subtle`, `line`, `line-soft`, `line-strong`, `violet`, `on-violet`,
  `violet-ink`, `lamp`, `on-lamp`, `flare`, `on-flare`, `flare-ink`, `accent`,
  `focus`. Nothing else. No `rounded-*`, no shadow, no gradient.
- Lamp as a FILL works in both editions (always with `text-on-lamp`). Lamp as
  TEXT or a thin line fails on day paper. Write `text-accent` or
  `border-accent` instead: lamp at night, violet by day. Inside `.band` accent
  is lamp in both editions, so the big countdown and hero figures sit in a
  `.band`.
- `.band` is the filled block (dark in both editions). Put `text-ink` and the
  other tokens inside it as normal.
- Rules in place of cards: `border-line` opens a section or bounds a control,
  `border-line-soft` goes between rows. Never box a list item.
- Fields are `.ss-field` with `.ss-field-label`. They follow the edition.

### 0.2 Type

| Use | Classes |
| --- | --- |
| Page h1 | `beacon-page-title` + `MASTHEAD_TITLE_SIZE` |
| Room h1 | `ss-display text-[30px] sm:text-[44px]` |
| View h2 | `ss-display text-[32px] sm:text-[40px]` |
| Block h3 | `ss-display text-2xl text-ink` + `border-b border-line pb-2` |
| Hero figure | `ss-display text-5xl sm:text-6xl` (`HERO_FIGURE`) |
| Second figure | `ss-display text-3xl` (`SECONDARY_FIGURE`) |
| Row figure | `ss-fig text-sm font-bold text-ink` |
| Label over a figure | `ss-label text-ink-subtle` |
| Kicker | `ss-kicker` |
| Help line | `text-sm text-ink-muted` |

Import `MASTHEAD_TITLE_SIZE` from `components/app-shell/masthead-card.tsx`, and
`HERO_FIGURE` and `SECONDARY_FIGURE` from
`components/league-blueprint/bits.tsx`.

### 0.3 Buttons

- Main action of a screen: `ss-btn ss-btn-lamp`. One lamp button is visible at
  a time per block; list rows may repeat it for Draft on the member's turn.
- Second: `ss-btn ss-btn-outline`. Send: `ss-btn ss-btn-violet`. Destructive
  confirm: `ss-btn ss-btn-flare`. In rows and headers add `ss-btn-sm` (44 px).
- A control that cannot be used now is `aria-disabled="true"`, never
  `disabled`. The class already draws the dashed look. Pressing it does
  nothing except announce the reason (0.6).
- A repeated button keeps its short visible word first and finishes the name
  with sr-only text: `Draft<span class="sr-only"> Lamar Jackson</span>`.
- While a request runs, the button keeps focus and its label becomes "Saving",
  "Drafting", "Sending" or "Creating". Ignore presses while it runs.

### 0.4 Shared player parts (`components/mock-draft/player-parts.tsx`)

Small pieces every list uses, so a player looks the same everywhere.

- `EntryPhoto({ entry, size })`. Player: `PlayerAvatar` from
  `components/season-pulse/bits.tsx` (logo for a team defense). Rookie pick:
  a `span aria-hidden` of the same size, `border-2 border-dashed
  border-violet-ink text-violet-ink ss-fig font-semibold`, text `1.01`. Font
  size 8 px at 28, 11 at 40 to 48, 15 at 64, 32 at 132.
- `OpenHole({ size })`: `aria-hidden`, `border border-dashed border-line`.
- `PlayerNameButton({ entry, href, className })`, where `entry` is a pool entry
  or a saved pick: `button type="button"`, text is the full name, `text-left font-bold text-ink underline decoration-1
  underline-offset-4 hover:no-underline min-h-11`. `aria-haspopup="dialog"`.
  Accessible name is the name alone. It calls `openPlayer(entryId)` from
  `useCardHost()` (`components/mock-draft/card-host.tsx`). With an `href` it is a
  link instead (results, section 14). With no card host and no `href` it is
  plain text. A rookie pick renders a plain `span` "{year} Rookie Pick {1.01}".
- `PositionChip` (`components/position-chip.tsx`) for the tag. For a rookie
  pick: `ss-tag ss-tag-dashed border-violet-ink text-violet-ink`, text "Pick".
- `NflLine({ code, long })`: `TeamLine` pattern from
  `components/league-blueprint/player-cell.tsx`: logo 20 px, then the code.
  `long` prints `nflTeamName(code)`. Null reads "Free agent". Keep the
  `dark:bg-ink` tile behind the Carolina logo.
- `CardHostProvider` gives `openPlayer(entryId)` and `openMember(key)` and holds
  which card is open. It takes `playerCard` and `memberCard` render props, so it
  imports neither card. The room shell passes them (sections 10.1 and 10.2).
- Order in a player line: photo, name button, position chip, injury flag, then
  on the next line the team and "age {n}". A null age is left out.

### 0.5 Stat words (`lib/mock-draft/stat-words.ts`, pure, tested)

| Figure | Normal | Null |
| --- | --- | --- |
| Finish | "QB3" (year in the header or "QB3 in 2026") | rookie: "Rookie, no games yet"; veteran: "Did not play in {year}" |
| Points per game | "24.8" (one decimal) | "No games" |
| Beat rate | "62%" (whole number) | "Not enough games yet" |
| Total points | "372.4" | "No games" |
| ADP | "14.2" | "No ADP" |
| Rookie pick rank | "Ranks about {36th} overall" | "No market value" |
| Anything else | | "Not available" |

When `missingReason` is set, a stacked row prints the finish words once and
drops the points per game part. Never print 0 for a null. Null words replace the
whole phrase, suffix included: "Did not play in 2026", never "Did not play in
2026 in 2026". A null beat rate in a stacked row reads "Beat rate: not enough
games yet".

`pickTimerWords(seconds)` in `lib/mock-draft/clock-words.ts` is the one source
for a time per pick: "No timer", "30 seconds", "1 minute", "90 seconds", "2
minutes", "5 minutes". Setup, Your room, the turn message, room controls and the
chat lines all use it.

Explainer line, used under every list that shows these figures, with an id
the table or list points at through `aria-describedby`:
"PPG is points per game. Beat rate is how often he scored at least what he was
projected to score."

### 0.6 Announcer (see section 13)

`useRoomAnnouncer()` gives `polite(text)` and `assertive(text)`. No component
under `components/mock-draft/` may write its own `aria-live`, `role="status"`
or `role="alert"`, except the copy buttons that already carry one. The hook
needs a `RoomAnnouncerProvider` above it. `/mock-draft/new` mounts its own
around `setup-form.tsx`. `room-client.tsx` mounts one around everything it
draws, so `lobby.tsx` and the room both sit inside it.

### 0.7 Headings, focus, views

- One h1 per route. Views are h2, blocks inside a view h3, teams h4 only when
  inside an h3 block.
- Focus never moves because of another person's action, with the exceptions in
  0.8 and 13.5.
- Nothing takes focus when the member's turn starts.
- Every dialog is `SlideUpDialog` with `labelledBy` pointing at its visible
  h2, or `ConfirmDialog` for a yes or no question. Both return focus to the
  opener.
- Dialogs stack (the player card, then its Draft confirm). `SlideUpDialog`,
  `ConfirmDialog` and `BottomSheet` share `lib/dialog-layer.ts`:
  - `isTopDialog`: Escape closes only the top dialog. That is the one holding
    focus, or, when focus fell to the page body, the last one opened.
  - `lockPageScroll`: a counted lock. The page scrolls again when the last
    dialog closes, in whatever order they close or are removed.
- `ConfirmDialog` has an optional `announcer` prop (13.1).
- Focus that follows a dialog closing runs in `useEffect`, not
  `useLayoutEffect`: the dialog's own cleanup gives focus back to the opener
  first.

### 0.8 Row focus keeper (`components/mock-draft/use-row-focus-keeper.ts`)

`use-row-handoff.ts` in the Draft Tracker is typed to roster groups and to the
reader's own press, so it cannot be imported. Copy its approach.

- Inputs: `containerRef`, `ids` (entry ids in shown order), `fallbackRef`.
- Each focusable control in a row carries `data-row-id` and
  `data-row-control` ("name", "injury", "draft", "queue", "up", "down",
  "remove").
- On `focusin` remember id, control and index. In `useLayoutEffect` on `ids`:
  if the remembered id is gone and `document.activeElement` is `body` (or the
  modal shell), focus the same control in the row now at that index, else the
  last row, else `fallbackRef` (the block's h3, `tabIndex={-1}`).
  Exception: when the control was "draft", focus that row's "name" button, else
  `fallbackRef`, never its Draft. An Enter meant for the gone row must not
  draft the next one.
- Queue rows are keyed by the pool row key, not the entry id: every rookie pick
  of a class shares one entry id.
- Then speak the normal pick line. If pick announcements are off, speak "{Name}
  was just drafted." Do not name the row that took focus: the screen reader
  reads the newly focused button by itself.
- The keeper ignores a row the member removed by their own press. Own draft:
  focus the h3 "Available players" (in the tray, its h3). Own Remove in the
  queue: focus the Remove button now at that place, else the h3 "Your queue",
  polite "{Name} removed from your queue."
- A keeper inside a `hidden` view does nothing.
- Used by the available list, the queue and the tray.

### 0.9 Breakpoints

- Below `lg` (1024): phone and tablet layout, bottom bar.
- `lg` and up: two columns `lg:grid-cols-[minmax(0,1fr)_320px] gap-8`.
- `xl` (1280) and up: the three stats get their own table columns.
- Add `/mock-draft` to `WIDE_PREFIXES` in `lib/page-width.ts`.
- A class that hides data below a width is allowed only where this file gives
  the second place that data shows.

## 1. Member name and badge (`components/member-name.tsx`, MD-T015)

Server-safe, no hooks. Props: `name: string`, `badge: MemberBadge | null`,
`className?`. Import `MemberBadge` and `BadgeStyle` from
`lib/permissions/badge-styles.ts`; do not declare them again. The styles are
`mark_full`, `mark_outline`, `tag_violet`, `tag_lamp`, `tag_flare` and
`tag_outline`. The badge carries no role name: print `badge.label`.

DOM, in order, inside `span inline-block max-w-full`. Everything is inline
flow (no flex and no `sr-only` here), so a screen reader reads the name and
role as one line:

1. `span` with the name, `font-bold text-ink break-words`. One text node.
2. With a badge: `<span class="text-[0px]">, </span>`, read aloud and not seen.
3. Mark styles: one `span ml-1.5 inline-block max-w-full` holding
   `<img src="/img/ff-beacon-mark-96.png" alt="" width=18 height=18
   class="mr-1.5 inline-block h-[18px] w-[18px] align-middle">` and the label
   as `ss-label font-semibold`, so the two stay together. `mark_full`: full
   color image, label `text-ink`. `mark_outline`: add `grayscale` to the
   image, label `text-ink-subtle`.
4. Tag styles: no image, the label in `ss-tag` plus `ss-tag-violet`,
   `ss-tag-lamp`, `ss-tag-flare` or nothing for outline. The tag wraps
   (`max-w-full whitespace-normal break-words`). On `.ss-row-mine` the violet
   tag has an on-violet border.

It reads "Michael, Admin". The capitals come from CSS; store and render
"Admin". The badge is never the only sign of anything.

`components/mock-draft/member-name-button.tsx` (MD-T068) wraps it in a
`button min-h-11 text-left aria-haspopup="dialog"`, name underlined like a
player name. It calls `openMember(key)` from the card host (0.4), and with no
card host it is the plain component. A computer team is never a button.

Adoption (MD-T016 to T018): replace only the element that prints the name in
the Signal Scout leaderboard, the Long Shot row and the Long Shot podium. Keep
their sizes and truncation.

## 2. Toast (`components/toast.tsx`, MD-T072)

Exports `ToastProvider`, `useToast()` (`show({ id, from, title, body, media })`,
`dismiss(id)`), rendered through a portal to `document.body`. `from` is the
plain name used in the Dismiss button; `title` is what shows. A toast has one
control, Dismiss.

- Stack: `section aria-label="New messages"`, rendered only while it holds a
  toast. `fixed z-30 right-4 flex w-[min(440px,calc(100vw-2rem))] flex-col
  gap-2`, bottom offset `calc(var(--tab-bar-h, 0px) + var(--md-tray-h, 0px) +
  1rem)`. Newest at the bottom, 3 at most; the oldest leaves first, but never
  one that is hovered or holds focus.
- Toast: `flex items-center gap-3 border border-line border-l-[10px]
  border-l-violet bg-wash p-3 text-ink`. Order: `media` (for chat, a 32 px
  initial tile, aria-hidden), text column (`title`, for chat a `MemberName`,
  then the message on up to two lines with `line-clamp-2`), "Dismiss" `ss-btn
  ss-btn-outline ss-btn-sm` with sr-only " message from {from}".
- No role, no live region. The caller announces.
- Leaves after 6 s. The timer stops while the toast is hovered or holds focus
  and starts again at 3 s after both end.
- Dismiss moves focus to the next toast's Dismiss, else to the element that
  had focus before the stack was entered, else to the current view's h2. That
  element is forgotten when the stack empties or is entered from the page body.
- Enter: `motion-safe:transition-transform` from 16 px below. With reduced
  motion it appears in place.

## 3. Setup walkthrough (`/mock-draft/new`, MD-T050)

Files in `components/mock-draft/setup/`: `setup-form.tsx`, `step-rail.tsx`,
`choice-tiles.tsx`, `lineup-stepper.tsx`, `room-summary.tsx`.

### 3.1 Page

`PageBody`, then `PageMasthead` with eyebrow "Mock draft", title "Start a mock
draft", description "Every choice is already filled in. Change what you like,
then create the room." Then the form.

`form` (`noValidate`, `aria-labelledby` the h1) in a grid
`lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]`, left column steps, right
column the summary. DOM order: step rail, steps, summary.

### 3.2 Step rail

`nav aria-label="Setup steps"`, `ol role="list"`, five equal cells with
`border-b border-line`, cells divided by `border-line-soft`. Each cell holds a
`button min-h-[52px] w-full`: number `ss-display text-[22px] text-accent`, then
the word. Words: "Format", "Size", "Clock", "Extras", "Invite". Below `sm` the
word sits under the number at 13 px. The current step's button has
`aria-current="step"` and `border-b-4 border-accent`. The other steps have no
bottom border, not even a transparent one (forced colors draws it). A step with an error adds
sr-only ", has an error" and a visible `ss-tag ss-tag-flare` "Fix".

- From `lg` all five steps are stacked and visible. A rail button scrolls to
  the step and focuses its h2. The current step is the one that last held
  focus.
- Below `lg` one step shows at a time (`hidden lg:block` on the others). Under
  it, a row: "Back" (outline, left out on step 1) and "Next: {next word}"
  (ink). Moving focuses the new step's h2 (`tabIndex={-1}`). The focused
  heading is the announcement.

### 3.3 Steps

Each step is `section aria-labelledby`, `py-6 border-b border-line-soft`. h2:
`flex items-baseline gap-3 ss-display text-[28px]`, with `ss-kicker` "Step 1"
then the title.

`ChoiceTiles` is a real radio group: `fieldset`, `legend` (`font-bold
text-[15px]`), grid `grid-cols-2 gap-2.5` (`xl:grid-cols-4` or `5` for short
labels). Each tile is a `label` holding a native `input type="radio"` with
`sr-only` and the text, so arrow keys work with no script.

- Tile: `relative flex min-h-[76px] cursor-pointer flex-col justify-center
  gap-0.5 border-2 border-line px-3 py-2.5`. Title `ss-display text-2xl`, help
  `text-[13px] text-ink-muted`. `hover:bg-wash` goes on tiles that are not
  chosen only: on the chosen one it would beat `bg-lamp` and put dark text on a
  dark fill.
- Chosen: `border-on-lamp bg-lamp text-on-lamp` (the dark edge keeps the tile
  visible on day paper), help text `text-on-lamp`, and a
  16 px `Check` icon top right (aria-hidden), so it is marked without color.
  In forced colors the check still shows.
- Focus, on the label: `has-[:focus-visible]:outline
  has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2
  has-[:focus-visible]:outline-focus`.

| Step and h2 | Group legend | Tiles: title, help |
| --- | --- | --- |
| 1 "Pick a format" | "Format" | One tile per `FormatChoice`. "1QB", "One quarterback starts". "Superflex", "Two quarterbacks can start". "Superflex, TE premium", "Two quarterbacks can start, tight ends score more". "1QB, TE premium", "One quarterback starts, tight ends score more". Any other format: its `displayName`, no help |
| 2 "Size the league" | "Teams" | "10", "12", "14", "16" |
| | "Rounds" | "15" "Quick", "20" "Standard", "25" "Deep", "30" "Full startup", then a select, below |
| 3 "Set the clock" | "Time per pick" | "No timer" "No rush", "30 seconds", "1 minute", "90 seconds", "2 minutes", "5 minutes". No sr-only words |
| | "When time runs out" | "Autopick" "The computer picks for anyone out of time, and for empty teams". "Wait" "Nobody is picked for. You pick for empty teams" |
| | "Computer speed" | "Instant" "No wait", "2 seconds" "Easy to follow", "5 seconds" "Slower". Left out when Wait is chosen |
| 4 "Add extras" | "Draft order" | "Snake" "The order turns around every round". "3RR" "Third round reversal. Round 3 runs the same way as round 2, which helps teams that picked late in round 1" |
| | "Next year's rookie picks" | "Leave out" "Players only". "Include" "Adds picks like {2027} 1.01 to the player list" |
| | "Rounds of rookie picks" | "1", "2", "3", "4". Only when Include is chosen |
| | "Team order" | "Random" "Shuffled when the draft starts". "By hand" "You set it in the lobby" |
| 5 "Invite people" | "Who can watch" | "Anyone with the link" "They need to sign in". "Drafters only" "Only people with a team" |
| | "Chat" | "On" "People can send messages", "Off" "No messages" |

Extra controls:

- Step 1, when prefilled from a league: "Filled in from your league, {name}."
  When the format is a nearest match add "This is the closest format we have."
- Step 2, under Rounds: label "Or choose another length", `select.ss-field
  max-w-40`, options 10 to 30. It and the tiles show the same value; no tile is
  checked for a length without one.
- Step 2, `details` "Starting lineup" (summary `min-h-11`, shows the current
  lineup as text: "1 QB, 2 RB, 3 WR, 1 TE, 2 FLEX, 1 SUPERFLEX"). Inside, one
  `LineupStepper` row per slot in `LINEUP_SLOT_KEYS` order: label, "Remove one"
  and "Add one" 44 px outline buttons (sr-only " {slot} spot") around the
  count. Slot names: "Quarterback", "Running back", "Wide receiver", "Tight
  end", "Flex (RB, WR or TE)", "Superflex (QB, RB, WR or TE)", "Kicker", "Team
  defense". The rows sit in `div role="group" aria-label="Starting lineup"`,
  which carries the lineup error; the buttons do not. Each press announces "{slot}, {n}". At a limit the button is
  aria-disabled and announces "{n} is the most for this spot" or "is the fewest
  for this spot". Changing the format resets the lineup only if the member has
  not edited it.
- Step 4, `details` "Advanced order", inside the Draft order `fieldset` after
  its two tiles: one tile "Linear", "Every round runs in the same direction". It
  belongs to the same radio group (same `name`). The `details` is always open
  while Linear is chosen, and its summary then reads "Advanced order, open while
  Linear is chosen".
- Step 4, "Your list order": the order control of section 6.5, `setup` mode.
  Help: "Only changes your own list. You can switch it any time in the room."
- Step 5, label "Room name", `input.ss-field maxLength=60`, default
  "{name}'s mock draft".

### 3.4 Your room panel

`aside aria-labelledby`, `.band p-6 lg:sticky lg:top-4 self-start`. Not a live
region (each radio already speaks).

1. `h2 ss-kicker` "Your room".
2. Room name, `ss-display text-[32px] mt-2`.
3. Total picks: `ss-display text-[76px] text-accent mt-5`, then `ss-label`
   "Picks in this draft". One text node for the number.
4. `dl mt-4` of `Leader` rows (`components/league-blueprint/sheet.tsx`):
   "Type" "Dynasty startup"; "Format"; "Teams"; "Rounds"; "Order" "Snake",
   "Snake with 3RR" or "Linear"; "Clock" "1 minute" or "No timer"; "Out of
   time" "Computer picks" or "Draft waits"; "Rookie picks" "48 picks, 2027 1.01
   to 4.12" or "Left out"; "Watching"; "Chat".
5. "Create the room" `ss-btn ss-btn-lamp w-full mt-6`, type submit.
6. Help: "You get a link to share on the next screen."

Below `lg` the panel shows under step 5 only. On steps 1 to 4 a one-line
summary sits above Back and Next: "{240} picks. {12} teams, {20} rounds."

### 3.5 Errors and refusals

On submit failure show, above the rail, `div tabIndex={-1} border-l-4
border-flare-ink pl-4`: h2 "Fix {n} thing(s) before you create the room", list
of links to each field with the message from `validateRoomSettings`. Focus it.
Each field gets `aria-invalid` and `aria-describedby` to its message in
`text-flare-ink`. In a radio group only the checked radio, or the first when
none is checked, is described by it. Changing the rounds clears a lineup error.

A link opens the field's step and any `details` around it, then focuses the
field. For a radio group, focus the checked radio, else the first.

- Open rooms limit: the server's message (the limit is an admin setting) with
  links to each room by name.
- Refusal with no message: "The room was not created. Your choices are still
  here. Try again."
- No answer (lost connection): "We could not tell if the room was created. Check
  your rooms before you try again." with the link "Check your rooms" to
  `/tools/mock-draft`.

### 3.6 For the page task (app/mock-draft/new)

`SetupForm` takes `onCreate(settings, ordering)`, which resolves to
`{ ok: true, code, orderingFailed? }` or `{ ok: false, message, errors?,
openRooms? }`. A `RoomRefusal` from `createRoom` fits the second as it is.

- The server action never calls `redirect()`. It returns the code and the form
  goes to `/mock-draft/{code}` itself.
- It calls `createRoom(settings)`, then saves `ordering` unless it is
  `{ id: "values", formatSlug: null }`. A failed save still returns
  `ok: true`, with `orderingFailed: true`. The form adds `?order=failed`, and
  the room draws `setup/order-failed-notice.tsx` when it sees that.
- `settings.roomName` is missing until the member types a name. Pass it on as it
  is; the server fills the default.
- `memberName` is `""` when the name has a blocked word, as in
  `lib/mock-draft/server/room-input.ts`, so the name shown is the name saved.
- `boardOffer`: "member" when `readFeatureAccessForUser(userId,
  "mock-draft-boards")` is "yes" or the reader has
  `mock_draft.publish_board`; else "unknown" when it is "unknown"; else from
  `loadAdReader()` and `loadAdWindow(new Date(), "mock-draft-boards")` as in
  `loadBoardOffer`: "membership", "buy" or "none".
- Board rows carry `formatSlug`, and `mismatch` holds the scope note only
  (`describeBoardMismatch` with the board's format as null).
- With "unknown", a `boardsProblem` is shown under the board rows. Without one
  nothing opens there.

## 4. Lobby (`components/mock-draft/lobby/`, MD-T051)

Same route as the room, shown while `status` is lobby. `room-client.tsx` draws
it inside the announcer provider and the card host.

DOM order: header, invite block, teams, settings, start bar.

1. Header: kicker "Mock draft, not started", h1 room name, tags (section
   5.1), help "{4} of {12} teams taken. Empty teams are drafted by the
   computer." With Wait chosen: "{4} of {12} teams taken. The room owner picks
   for empty teams."
2. Invite, `.band p-6`: h2 "Invite people", text "Send this link. They need a
   free account to join.", the link as text in a read-only `ss-field ss-fig`
   labeled "Room link", then `CopyLinkButton size="lg"` label "Copy link",
   ariaLabel "Copy link to this room".
3. h2 "Teams". `ol role="list"` of rows, `ss-row items-center flex-wrap`:
   - Seat number `ss-display text-3xl w-12`, sr-only "Team ".
   - Avatar initial tile 40 px (`bg-violet text-on-violet` for the reader,
     `bg-wash` for others, `OpenHole` when empty).
   - Name: `MemberNameButton` (plus `ss-tag ss-tag-ink` "You"; a violet tag has
     no visible edge on this violet row), team name under it in `text-sm
     text-ink-muted`. Empty: "Open" and "Computer team if nobody joins". With
     Wait chosen: "Open" and "The room owner picks if nobody joins".
   - Computer mode (computer teams only): see below.
   - Action: "Take this team" only while the reader has no team (lamp for the
     first open one, outline otherwise), or "Leave team" (outline) on the
     reader's own. With a team and an open seat, help above the list: "To switch
     teams, leave yours first."
   - Owner, on another person's row: "Open this seat" and "Make room owner"
     (outline small, sr-only ", {Jo}"), each behind a ConfirmDialog with the
     words of the owner controls (with Wait chosen, opening says "You pick for
     {Jo}'s team if nobody joins."). Opened: polite "Team 2 is open.", focus the
     row's mode select. Handed over: focus the h2 "Teams".
   - The reader's row is `ss-row-mine ss-row-edge`. Its outline buttons do not
     fill on hover (white ink on the day wash fails contrast); they underline.
4. Team name, in the reader's row: label "Team name", `input.ss-field
   maxLength=30`, "Save". Saved: polite "Team name saved." A refusal is shown
   under the field, tied to it, and the field takes focus. Unsaved text stays
   when the owner moves the team.
5. Settings: h2 "Room settings", the `Leader` list from 3.4 plus "Lineup",
   "Team order" ("Random" or "By hand") and, with autopick on, "Computer speed".
   The owner gets "Change settings", which opens the setup steps in a
   `SlideUpDialog` with "Save settings", and "Close the room" (flare, confirmed;
   a refusal is shown under it).
   - Edit mode of the setup form: one step at a time at every width with Back and
     Next, step headings h3, "Save settings" on every step with the help
     "Everyone in the room sees the change." No "Your list order", league line or
     room panel. Teams cannot go below the number of people seated ("{11} people
     have a team. Keep at least that many teams, or open a seat first."); when
     Teams goes down: "People in the teams you remove move to an open team."
     Polite "Saving the settings.", then "Room settings saved." No change: send
     nothing, polite "Nothing has changed." Failures: "Fix {n} thing(s) before
     you save", "The settings did not change. Try again.", "We could not tell if
     the settings were saved. Check the room settings and try again."
6. Start bar, owner only: `.band` sticky at the bottom of the page column
   (above the site tab bar on a phone, `bottom: var(--tab-bar-h, 0px)`). Text
   "Ready when you are." and "Start the draft" (lamp). Sending: polite
   "Starting the draft." A refusal is shown in this bar, tied to the button.
   With every team taken while the confirm is open its body is "Every team is
   taken." ConfirmDialog when any
   seat is open: title "Start the draft?", body "{8} teams are open. The
   computer will draft them." (with Wait chosen: "{8} teams are open. You will
   pick for them."), buttons "Start" and "Wait". Others see "Waiting for
   {owner} to start."

Seat claim: focus moves to the Leave team button that replaced the pressed
one. Polite: "You have team 6." Someone else: polite "{Jo} took team 8." or
"{Jo} left team 8." A changed number, in either order mode: "{Jo} is now team
3." and, for the reader unless they pressed Move, "You are now team 3." Taken
first: "Someone just took that team. Pick another."
When someone else's action removes the focused control, focus goes to the same
control in the reader's new row (Leave team, team name, Save), the next open
team's Take button or mode select, or the h2 "Teams". When the draft starts
while focus is in the lobby, follow 13.5.

Name step: a member with no display name presses "Take this team" and gets a
`SlideUpDialog desktopPlacement="center"`: h2 "Choose a name", help "Other
people in the room see this.", label "Your name", `input maxLength=30`, "Save
and take team {6}". Errors: "Enter a name.", "That name cannot be used. Try
another."

Hand-set order (owner, `seatOrder` manual): each row adds "Move up" and "Move
down" 44 px outline icon buttons named "Move {Jo} up". Focus stays on the
pressed button in its new row. Polite: "{Jo} is now team 3." Ends are
aria-disabled. With Random, help above the list: "The order is shuffled when
the draft starts. These numbers will change."

Computer team mode (`plan-select.tsx` and `plan-tag.tsx`, MD-T103, MD-T115): in
an open row the owner sees a labeled select, label "Computer mode" with sr-only
" for team {7}", options "Random", then every mode the room offers from
`lib/mock-draft/cpu-modes`: "Competitor", "Balanced", "Rebuilder". Others see the
mode as a tag. Above the list, `details` "What the computer modes mean" with a
`dl`: "Random" "The team gets one of these modes when the draft starts. They are
spread evenly over the random teams.", then each mode's label and its `meaning`
from its own file. Change: polite "Team 7 mode: Rebuilder." Tags elsewhere start
with sr-only "Computer mode: " and take their look from the mode: Competitor
`ss-tag-ink`, Balanced `ss-tag`, Rebuilder `ss-tag-violet`, Random
`ss-tag-dashed`.

## 5. Room shell, header and clock (MD-T052, T053)

Files are in `components/mock-draft/room/` (section 20). `room-client.tsx` is
the only file that imports every view. Each part below takes props typed from
`lib/mock-draft/types.ts` and never imports the shell. Where this file says a
view has a slot, the shell passes the part in as a `ReactNode`.

DOM order: the room's announcer outlet, header, clock band, view links (`lg`
up), Read the room row, connection line, the current view, toasts, the phone
bar.

### 5.1 Header

`header py-4 sm:py-6`, grid with the name left and controls right.

- `ss-kicker`: "Mock draft, live", "Mock draft, paused" or "Mock draft,
  finished". This is the status word.
- h1: room name.
- Line `text-sm text-ink-muted`: "You are team {6}, {team name}." or "You are
  watching."
- Tags, `ul role="list" flex flex-wrap gap-2 mt-3` of `ss-tag ss-tag-wash`:
  format, "{12} teams", "{20} rounds", "Rookie picks" when on. With 3RR on,
  `ThreeRrTag` (`three-rr-tag.tsx`, MD-T069): `ss-tag ss-tag-lamp` "3RR", here
  with `explain`, which adds an `InfoTooltip`: "3RR means third round reversal.
  Round 3 runs the same way as round 2, then the draft goes back and forth as
  usual."
- Controls: owner "Pause" or "Resume" (outline small) and "Room controls"
  (outline small, `aria-haspopup="dialog"`). Everyone: "Settings" (outline
  small), which opens section 13.3. A watcher or late arrival: "Take a team"
  (lamp small) when a computer team is open; it opens a dialog listing those
  teams with their roster size: "Team 4, 6 players so far", "Take over".

### 5.2 Clock band

`section aria-label="On the clock"`, `.band sticky top-0 z-20 px-4 py-3 sm:px-6
sm:py-4`, grid `grid-cols-[minmax(0,1fr)_auto] gap-x-6 items-center`. Sticky at
every width, so it is the room's one clock: the right rail does not repeat it.
No ancestor may set `overflow-hidden`. A ResizeObserver writes its height to
`--md-band-h`, and `html` gets `scroll-padding-top: calc(var(--md-band-h) +
8px)` while the room is mounted (WCAG 2.4.11).

When the view is under 480 px high (400 percent zoom makes it about 320 by 256)
the band and the tray are not sticky: `[@media(max-height:479px)]:static` on
both, `--md-band-h` and `--md-tray-h` are 0, and the tray starts collapsed.

1. Square: `h-3.5 w-3.5 bg-lamp`, `aria-hidden`. It pulses for 4 seconds when
   the pick changes, then stays still:
   `motion-safe:animate-[pulse_2s_cubic-bezier(0.4,0,0.6,1)_2]`, with the pick
   number as its React key so it starts again. `bg-violet-ink` and still when
   paused.
2. Message: `p ss-display text-2xl sm:text-4xl`.
3. Under it `text-sm text-ink-muted`.
4. Time: `p role="timer" ss-fig text-[34px] sm:text-[56px] font-semibold
   leading-none text-accent`, content sr-only "Time left " then "0:42". No
   live region.
5. Bar, spans both columns: `h-1.5 bg-line mt-2` (`bg-wash` vanishes in a band), fill `bg-lamp`, width by time
   left. `aria-hidden`. `motion-safe:transition-[width] duration-1000 linear`.

| State | Message | Line under it | Time |
| --- | --- | --- | --- |
| Your turn | "You are on the clock" | "Round 2, pick 7. Pick 19 overall." | "0:42" |
| Someone else | "{Team 7} is on the clock" | "Round 2, pick 6. Pick 18 overall. You pick next." or "You pick in {12} picks." or "You have no picks left." | "0:42" |
| Computer team | same, plus tag "Computer" | same | "0:03", or "Picking" when instant |
| Member on autopick | as for someone else or your turn | same | computer speed, or "Picking" when instant |
| Empty team, Wait on, owner's screen | "{Team 4} is on the clock" | "You pick for them. Pick 18 overall." | "0:42" |
| Empty team, Wait on, everyone else | "{Team 4} is on the clock" | "The room owner picks for them. Pick 18 overall." | "0:42" |
| No timer | as above | as above | "No timer" at `text-2xl` |
| Out of time, Wait on | "{Jo} is out of time" | "The draft waits for this pick." | "0:00", also after the deadline is cleared and while paused |
| Out of time, Wait on, your turn | "You are out of time" | "The draft waits for your pick." | "0:00" |
| Next pick not known yet | "Waiting for the next pick" | none | time left, or nothing |
| Paused | "Draft paused" | "{Jo} picks when it resumes." | time left, no bar motion |
| Paused by itself, nobody in the room | "Draft paused" | "Paused because nobody was here." | time left, no bar motion |
| Finished | "The draft is finished" | "All {240} picks are in." | link "See results" (lamp) in its place |

On the member's turn the band gains `border-l-8 border-lamp`.

Watchers get the line without the "You pick" part.

### 5.3 View links

`nav aria-label="Room views"`, `ul flex`, each `a.ss-seg min-h-12 flex-1`,
`-ml-px` after the first, `aria-current="page"` on the open one. Labels:
"Draft", "Board", "Teams", "Chat and log". Behavior copies `DraftRoom` in
`app/leagues/[league_id]/draft/draft-room.tsx`: `?view=draft|board|teams|chat`,
`pushState`, modified clicks left alone. Focus stays on the link. Polite:
"Showing Board." With unread chat, the last link reads "Chat and log" plus
`ss-tag ss-tag-violet` "{3} new". When chat is off it reads "Log".

Each view is `section aria-labelledby` its h2 with `tabIndex={-1}`. The Draft
view stays mounted (`hidden`) so a search is kept. Board, Teams and Chat render
only when open. Room state in the shell holds the unsent chat message, the chat
scroll place and the unread count, so the chat panel can go and come back. The
panel is drawn in the rail when the Draft view is open from `lg`, and in the
Chat view when that is open, so there is only ever one.

### 5.4 Other states

- Loading: `role` none, text "Loading the room" in the h1 place, then blocks
  shaped like the band and ten rows, `bg-wash`, aria-hidden, no shimmer.
- Load failed: h1 "This room did not load", "Check your connection and try
  again.", button "Try again". When the server refused for too many requests, its
  own sentence stands in place of the text.
- The h1 of every notice here has `tabIndex={-1}`, so 13.5 can focus it.
- No room for this reader. The server gives one answer for a closed room, a wrong
  code and a drafters only room, so it never tells which rooms exist. All three
  notices have the links "Start a mock draft" (lamp) and "My mock drafts".
  - A visitor: h1 "You cannot open this room", "It may be closed, it may be for
    drafters only, or the link may be wrong. Ask the person who invited you."
    Someone who was in the room gets this too when the reason is not known.
  - Someone who was in the room when its owner closed it: h1 "This room is
    closed", "The room owner closed it."
  - Someone who was in a drafters only room and has no team: h1 "This room is for
    drafters only", "The room owner turned off watching."
- Signed out while in the room: the invitation notice of section 15, with the
  line "You were signed out. Sign in to go back to your draft." under its h1.
  Announced once.
- Feature off: h1 "Mock drafts are switched off right now", "Check back soon.",
  link "Open On The Clock". Suspended: the existing suspended notice.
- Connection line, `p text-sm text-ink-muted` with `WifiOff`: "Live updates are
  down. The room checks for new picks every few seconds." Shown, and
  announced once, when it has been down for 3 seconds, and "Live updates are
  back." when it goes. The lobby shows it too.
- Taking back control, Pause, Resume or a queue save that failed: the words in a
  line under the connection line, `border-l-4 border-flare-ink pl-3`, until the
  next action. Announced once by the action, so the line is not a live region.
- A pick refused by the server: polite text plus a visible line above the list,
  `border-l-4 border-flare-ink pl-3`: "{Name} was just taken. Pick someone
  else.", "Your time ran out before that pick arrived.", or "That pick did not
  go through. Try again."

## 6. Draft view (`components/mock-draft/draft/`, MD-T054)

h2 "Draft" is `sr-only`. Grid: main column, then `aside aria-label="Your team"`
320 px from `lg`. `draft-view.tsx` has slots for the parts other tasks own:
`banner` (12.2 and 12.4), `roster` (6.6), `chat` (section 11) and
`phoneButtons` (section 17).

### 6.1 Reason line (`reason-line.tsx`)

`p text-sm text-ink-muted` with an id from `useId`. There is one in each of the
Draft view (above the spotlight), the tray, the queue sheet and the player card,
because more than one of these can be mounted. Every aria-disabled Draft button
points with `aria-describedby` at the one beside it. Pressing the button
announces the line. The refusal line of 5.4 is drawn by the same component.

- Not your turn: "You can draft on your turn. {Team 7} is picking now."
- Paused: "The draft is paused. You can draft when it resumes."
- Your turn: "Your turn. Draft anyone on this list." (nothing is disabled)
- Picking for another team (12.2): "Picking for {Team 4}. Choose anyone on this
  list." (nothing is disabled)
- Finished: the list is replaced by "The draft is finished." and "See results".

Watchers see no Draft or Queue buttons and the line "You are watching. Take a
team to draft."

### 6.2 Best available (`spotlight-card.tsx`)

`section aria-labelledby`, `.band p-5 sm:p-6 flex flex-wrap items-center
gap-x-6 gap-y-4`. It shows the first entry of the member's own order, ignoring
filters and search.

1. `EntryPhoto size={132}` (96 below `sm`).
2. Text column: `h3 ss-kicker` "Best available" ("First on your list" in A to Z order); name button `ss-display
   text-[34px]`; chip, injury flag, `NflLine long`, "age 29"; reason
   `text-sm text-ink-muted`.
3. `dl` full width, `grid grid-cols-3 gap-3 border-t border-line-soft pt-4`:
   dt `ss-label` "{2026} finish", "Points per game", "Beats projection"; dd
   `ss-display text-3xl sm:text-[44px]`. Words in place of a figure drop to
   `text-base font-sans normal-case font-semibold`.
4. "Draft {Lamar Jackson}" `ss-btn ss-btn-lamp`, full width below `sm`, and
   "Queue" outline.

Reason, first that fits: "Fills your open {quarterback} spot.", "Fits your
open flex spot.", "Fits your open superflex spot.", "Adds depth. Your starters
at {running back} are set." Watchers: no reason. Rookie pick: name "2027 Rookie
Pick 1.01", line "Ranks about 36th overall. A pick in the {2027} rookie
draft.", no `dl`.

### 6.3 Search and filters

h3 "Available players" (`tabIndex={-1}`, the focus fallback). Beside it, from
`lg`, "Go to your queue" `ss-btn ss-btn-outline ss-btn-sm`, which focuses the h3
"Your queue" (`tabIndex={-1}`) in the rail; watchers do not get it. Right of
them the order button (6.5).

- Search: `label ss-field-label` "Search players", `input type="search"
  .ss-field`. Filters as typed. 400 ms after typing stops: polite "{12} players
  match." or "No players match."
- Filters: `div role="group" aria-label="Show"` of `button.ss-seg` with
  `aria-pressed`, one pressed at a time, wrapping: "All", "QB", "RB", "WR",
  "TE", "Rookies", "Rookie picks" (when on), "K", "DEF" (when the lineup has
  them). QB to DEF carry the noun as sr-only (" quarterbacks"). Polite:
  "Showing {31} tight ends."

### 6.4 The list (`available-table.tsx`)

Native `table.ss-table`, `caption.sr-only` "Available players, {FF Beacon
rankings} order.", `aria-describedby` the explainer line.

| Column header | From `xl` | Below `xl` |
| --- | --- | --- |
| "Order" | `ss-fig` number | same, `w-8` |
| "Player" (`th scope="row"`) | photo 48, name line, team line | same, and the three stats as a third line |
| "{2026} finish" | own cell | `hidden xl:table-cell` |
| "PPG" | own cell | hidden, as above |
| "Beat rate" | own cell | hidden, as above |
| "Actions" | Draft, Queue side by side | stacked, 84 px wide, `lg` side by side |

Third line below `xl` (`xl:hidden`): `ss-fig text-xs text-ink-muted flex
flex-wrap gap-x-4`, "**QB3** in 2026", "**24.8** PPG", "**62%** beat rate" with
the bold part `text-sm font-bold text-ink`. Null words replace a whole part
(0.5). Only one copy is ever displayed, so a screen reader meets each figure
once.

`abbr` on the "Player" `th` is the player's name. Below `xl` the stats line is
in the `th`. MD-T092 checks what NVDA and VoiceOver repeat when moving across a
row. If the whole cell is repeated, the `th` keeps only the photo and name
button, and the chip, flag, team, age and stats move to a second cell headed
"Details".

- Draft: lamp small on the member's turn, aria-disabled otherwise.
- Queue: outline small. The word is always "Queue". Pressed adds `bg-wash`, a
  check icon (aria-hidden) and `aria-pressed="true"`. Names end with the
  player's name. Polite: "{Name} added to your queue, number {3}." and "{Name}
  removed from your queue."
- Tier lines (imported board): each tier is its own `tbody`, whose first row is
  one `th scope="rowgroup"` spanning the columns, reading "Tier {2}", `ss-kicker
  border-t border-line`. Players after the last ranked one are one more `tbody`
  headed the same way: "Not on your board. FF Beacon order from here."
- Ten rows, then "Show 25 more" (outline). Focus goes to the first new row's
  name. Polite: "Showing {35} of {612}." When all show, the button goes away
  and focus lands on the first new row as before.
- Empty: "No players match. Clear the search or choose All." with "Clear".
- Under the table: the explainer line (0.5).

Rookie pick rows: order cell as usual; the name line is "2027 Rookie Pick 1.02"
plus `ss-tag ss-tag-lamp` "Next up"; second line "Ranks about 36th overall";
the three stat cells merge (`colSpan=3`) into that same text from `xl`, where
the second line is hidden. In the "Rookie picks" filter the later picks show an
aria-disabled button "Not yet" with sr-only " {2027 Rookie Pick 1.03}" and the
visible line "Opens after 1.02 is taken." Pressing it announces that line. Help
above the filtered list: "Rookie picks go in order. The first team to take one
gets 1.01."

Confirm step (on by default): `ConfirmDialog` title "Draft {Lamar Jackson}?",
body "Quarterback, Baltimore Ravens. Pick 19 overall.", buttons "Draft" and "Go
back", and an outlet in its `announcer` prop (13.1). If the turn ends or the
player goes while it is open, close it and announce the refusal line. That line
is spoken after the dialog has gone, through the next outlet. After a pick:
focus the h3 "Available players", polite "You drafted {Lamar Jackson}. You pick
again in {11} picks." or "You drafted {Lamar Jackson}. That was your last pick."

### 6.5 Order control (`order-control.tsx`, MD-T054)

One component, three modes: `setup`, `list`, `tray`. It takes `boardAccess` and
two slots, one for what opens under each of the two board rows, and imports
neither part. The caller (setup form, shell or tray) passes `PlusOrderOffer`
(MD-T076) when the reader has no access and `BoardPicker` (MD-T081) when they
do. `BoardPicker` takes `kind` "mine" or "staff" and its rows as props, so
MD-T083 adds the staff list data and no component.

- Button, outline small: "Order: {FF Beacon rankings}", `aria-expanded`,
  `aria-controls`. In `setup` the panel is always open and there is no button.
- Panel: `div role="group" aria-label="Order my list by" border border-line
  p-4`, directly after the button's row. Escape closes it and returns focus.
- `ul role="list"`, each row `border-b border-line-soft` and one
  `button aria-pressed min-h-[52px] w-full flex justify-between text-left`:

| Name | Help |
| --- | --- |
| "FF Beacon rankings" | "Our dynasty rankings, updated every morning." |
| "Sleeper ADP" | "Average draft position: where Sleeper drafters take each player. Last changed {December 1, 2026}." If no change was found in the history read, the second sentence is "Has not changed since at least {date}." in setup and is left out in a room. If the date cannot be read, it is "The date it last changed did not load." Setup shows no second sentence while the date is on its way. |
| "A to Z" | "By last name." |
| "My rankings" | "One of your Beacon Ranker boards." |
| "Staff rankings" | "A board shared by FF Beacon staff." |

  The first three rows carry `aria-pressed`. My rankings and Staff rankings open
  a list, so for a member with access they are plain buttons with sr-only ",
  choose a board"; the one in use shows `ss-tag` "In use" and the board's name.
  The pressed row is `bg-ink text-ground` with a check icon, and its help text is
  `text-ground` too, because `text-ink-muted` fails there. Choosing an order
  closes the panel (not in setup), focuses the button and says "Your list is in
  {Sleeper ADP} order."
- Under FF Beacon rankings, when chosen: label "Rankings format", select of
  the dynasty formats, help "Changes your list only. The room stays
  {Superflex}."
- My rankings and Staff rankings open the board list in place, focus on its
  heading "Choose a board". It is an h4 in `list` and `tray` mode and an h3 in
  `setup` mode, where it follows the step h2. Rows: board name `ss-display
  text-2xl`; line "{Superflex}. {All positions}. {240} players. Updated
  {December 28}.", with "By {MemberName}." first for a staff board; mismatch in
  words as well, `ss-tag ss-tag-dashed`: "Built for {Redraft 1QB PPR}", "Ranks
  only {running backs}"; button "Use this board" with sr-only the board name.
  "Back to orders" above the list.
  After import: "Your list follows {My startup board}. {4} players on it are not
  in this draft." The second sentence only when true. My boards in use also show
  "Refresh from my board", help "Copies your latest changes into this room."
- No boards: "You have no ranking boards yet." with link "Make one in Beacon
  Ranker" (new tab). No staff boards: "No staff boards are shared right now."
- Membership ended during the draft: the board in use stays in use. "Refresh
  from my board" then opens the offer below.
- Failure: "Your list order did not change. Try again." For a board, the picker
  shows and speaks it (or the server's own words); the shell does not.
- When rows arrive after the board list opened, say once "{3} boards." ("1
  board.") or the empty line.
- A staff board is spoken as "{label} by {publisher}". The board in use has the
  "In use" tag beside its name and ", in use" in its button's name.
- While a board is in use and some of its players are not in the room, the list
  (view and tray) shows "{4} players on {board} are not in this draft." (1: "1
  player on {board} is not in this draft.").

Beacon Plus lock (`plus-order-offer.tsx`, MD-T076). It takes `state`: "member"
and "unknown" (membership not read) draw nothing; "buy" draws the link below;
"membership" (order pending) draws "Open your membership" (new tab) in its
place; "none" (not on sale) draws no link. When the reader has no
access, the order control gives the two rows `ss-tag ss-tag-lamp` "Beacon Plus"
and `aria-expanded`, with no `aria-pressed`. Never aria-disabled. Pressing
one shows, right after that row, `div role="region" aria-labelledby border-2
border-line-strong p-4`: heading (h4, or h3 in `setup` mode) `ss-display
text-2xl` "Draft from your own rankings" or "Draft from staff rankings"; "Beacon
Plus lets you use your boards, or a staff member's, in any mock draft.";
`GetPlusLink`; "Not now" (outline).
Focus stays on the row; polite "Beacon Plus offer. Your list order has not
changed." `GetPlusLink` gains a `newTab` prop (`target="_blank"
rel="noopener"`, sr-only " (opens in a new tab)") so nobody leaves a live draft.

### 6.6 Rail

Three `section`s, `space-y-8`. Not sticky (it can be taller than the screen).

1. "Your queue" (`queue-panel.tsx`): h3 (`tabIndex={-1}`); `ol role="list"`
   rows: number, photo 40, name button, chip, injury flag, `NflLine`; buttons on
   a second line: "Move up", "Move down", "Remove", each 44 px high with sr-only
   " {name}", and "Draft" (lamp small) on the member's turn. Focus follows a
   moved row's pressed button to its new place; after Remove see 0.8. Polite:
   "{Name} is now number 2 in your queue." Ends aria-disabled. Help: "If your
   time runs out, your top queued player is drafted for you." With Wait on:
   "Your queue is your own shortlist. Nobody is picked for in this room."
   Empty: "Your queue is empty. Press Queue on a player to line him up."
2. "Your lineup" (`roster-panel.tsx`, `TeamRoster` from
   `lib/mock-draft/roster.ts`): h3, "{3} of {10} starters filled" help; `ul`
   rows `flex items-center gap-2.5 py-1.5 border-b border-line-soft`: slot
   `ss-label w-12` ("QB", "RB", "WR", "TE", "FLEX", "SF", "K", "DEF", sr-only
   words for FLEX "flex" and SF "superflex"), photo 28 or `OpenHole`, name
   button, team logo with code, flag; open reads "Open" in `text-ink-subtle`.
   Then h4 "Bench" and h4 "Rookie picks" when they have rows.
3. "Chat" from `lg`: the panel of section 11 in `compact` mode: last 20 lines
   in a `max-h-72` scroll box, field and Send. Drawn only while the Draft view
   is open (5.3).

Watchers get only Chat. Below `lg` the rail is not drawn; see section 17.

## 7. Board view (`components/mock-draft/board/`, MD-T055)

h2 "Draft board", help "Teams across, rounds down." with 3RR: "3RR on. Round 3
runs the same way as round 2." Right: `role="group" aria-label="Board layout"`
with `ss-seg` buttons "Board" and "List" (`aria-pressed`), at every width.

The first control in this heading row, at every width while a tray is there, is
"Go to the draft tray" `ss-btn ss-btn-outline ss-btn-sm`. It opens the tray to
half if it is closed and focuses the tray's h3 (`tabIndex={-1}`).
`board-view.tsx` has a `tray` slot and an `onGoToTray` prop.

### 7.1 Table

Copy the structure of `app/tools/on-the-clock/draft-board.tsx`. Scroll box:
`tabIndex={0} role="region" aria-label="Draft board, scrolls sideways"
relative overflow-x-auto scroll-pl-20` (positioned, so hidden text cannot widen
the page and cells measure from the box) with its inset focus outline. The scroll padding
keeps a focused button out from under the sticky Round column (WCAG 2.4.11).
`table min-w-full border-collapse text-xs`, visible `caption text-left` with the
help text above, in a `sticky left-0` span so it stays in view. When names are
pressable it adds "Arrow keys move between picks."

Keyboard: the made cells have one roving tab stop, starting on the latest pick.
Arrow keys move by row and column, Home and End to the ends of the row. The
table keeps its native semantics (no `role="grid"`). Cells and rows draw focus
inside their own edge; the cell on the clock widens its outline to 7 px.

- Column heads `th scope="col" min-w-36 border-b border-line px-2 py-2
  text-left`: `MemberNameButton` or "Team 7" with "Computer"; mode tag; a team
  on autopick adds `ss-tag ss-tag-dashed` "Autopick". Beside a mode tag the word
  "Computer" is hidden from screen readers, which hear "Computer mode". The reader's `th` is
  `ss-row-mine`, which resets the ink, rule and focus colors for violet, and
  adds "(You)".
- Row head `th scope="row" sticky left-0 z-10 bg-ground px-2 w-16`: round number
  `ss-display text-2xl` with sr-only "Round "; then `RoundArrow`
  (`round-arrow.tsx`, MD-T069): `svg 30x12 aria-hidden text-accent`, flipped with
  `-scale-x-100` for right to left, with sr-only ", left to right" or ", right to
  left"; round 3 with 3RR adds `ThreeRrTag` and the words are ", right to left,
  third round reversal". Direction comes only from `roundDirection()` in
  `lib/mock-draft/order.ts`.
- First cell of `thead`: `th scope="col" sticky left-0 z-10 bg-ground` "Round".
- Cells come from `pickNoForSeat`; `border border-line-soft px-2 py-2
  align-top`. No `aria-label` on a `td`: its text is what is read.

| Cell | Look | Text |
| --- | --- | --- |
| Made | flat | line 1: "#18" `ss-label`, chip at the right; line 2: photo 40, full name as `PlayerNameButton` (wraps), flag; line 3: logo 16 and code |
| Yours | `ss-row-mine` | line 1 "#6, yours" |
| Latest | flat | line 1 "#18, latest" |
| Rookie pick | flat | "Pick" tag, dashed square 40, "2027 1.01", "Rookie pick" |
| On the clock | `otc-onclock-cell` | "#19", "On the clock" `ss-display text-xl`, then "You" or nothing. No time here: the band has it |
| Your next | `bg-wash` | "#31", "Your next pick" |
| Open | none | "#36", "Open" |
| Changed | flat | adds "Changed" `ss-label` |

- On open and on each new pick, scroll the box sideways so the on-the-clock
  column is in view, only when the pointer and focus are outside the box.
  Instant with reduced motion.
- Memoize a cell on entry id, state and injury level.

### 7.2 List

Help above the list: "2.06 is round 2, pick 6. The number in brackets counts from
the first pick." Each round is an h3 "Round 2, right to left" followed by its own
`ol role="list"`. Pick order, one row per made pick then the pick on the clock:
`ss-fig` "2.06" with "(18)", photo 40, name, chip, flag, team code, drafter (a
plain name, or the team name with "Computer"; no button). The row on the clock
adds "Autopick" when it is on. Open later picks are not listed; a line after the
last list says "{221} picks to go." and, when the reader has one, "Your next
pick is {2.05} ({17})."

### 7.3 Draft tray (`draft-tray.tsx`, MD-T064)

Last child of the Board view, not drawn on results. `section aria-labelledby`,
`sticky z-20 mt-6 border-t-4 border-accent bg-wash`, `bottom: var(--tab-bar-h,
0px)`. Being in the
flow, it sits below the last round when the page is scrolled to the end, which
is what plan 12.10 asks the bottom padding to do. A ResizeObserver writes
`--md-tray-h`; while mounted, `html` scroll-padding-bottom is
`calc(var(--tab-bar-h, 0px) + var(--md-tray-h) + 8px)`.

- Grip: `div aria-hidden h-11 -mb-6 cursor-grab touch-none` holding a `h-1.5
  w-12 bg-line` bar. Pointer drag snaps to the nearest stop.
- Header: one row with h3 "Draft from here" `ss-display text-2xl`
  (`tabIndex={-1}`), the state in words under it ("Tray half open.", not a live
  region), and "Taller" and "Shorter" outline small, aria-disabled at the ends,
  described by the state line; Taller has `aria-expanded` and `aria-controls`.
  Then "{Team 7} is on the clock." only when paused, watching or picking for a
  team (the reason line says it otherwise); the reason line; "Back to the board"
  outline small, which focuses the board's scroll box, or the h2 "Draft board"
  when the list layout is open; order button (6.5, `tray` mode).
- Finished draft: always collapsed, with no grip, state line, Taller or Shorter.
- Stops size the body; the measured header (`--md-tray-head`) is added on top.
  Collapsed (header only, body `hidden`), half `head + min(45dvh, 320px)`, tall
  `calc(100dvh - var(--md-band-h) - var(--tab-bar-h, 0px) - 96px)`, capped at
  640px from `lg`, and never less than half. All within `max-height: 100dvh`
  less the band and tab bar. Under 480px of height the tray is its natural
  height and nothing inside it scrolls.
- While focus is in the tray, `html` scroll-padding-bottom leaves the tray out.
  The body scrolls (`ss-scroll overflow-y-auto`). Default half; collapsed for a
  watcher. The stop is saved per member in `mock_draft_member_views`. Polite: "Tray closed.", "Tray half open.", "Tray fully open."
- Body `lg:grid-cols-[1.7fr_1fr] gap-6 p-4`. Left: search and filters in one
  wrapping row, then `ul role="list"` rows: order number, photo 28, name
  button, chip, flag, "**TE1** in 2026", "**15.9** PPG" (null words as in 0.5),
  Draft. Ten rows and "Show 25 more". Explainer line: "PPG is points per game."
  Right: h4 "Your queue", rows with photo, name and Draft.
- Below `sm` a row wraps: the two stats go under the name.
- It uses the same list hook (`use-available-list.ts`), confirm step and focus
  keeper as the Draft view, and its own reason line in the tray header (6.1).
- While the owner picks for a team (12.2) the banner shows in the tray header
  too, through a `banner` slot.

## 8. Teams view (`teams-view.tsx`, MD-T056)

h2 "Teams". Label "Show", select: "All teams", "My team", then each team. Below,
`grid gap-x-8 gap-y-10 md:grid-cols-2 xl:grid-cols-3`. The reader's team first,
then seat order.

Each team: `section aria-labelledby`. h3: seat number `ss-kicker`, then the
team name `ss-display text-2xl`; under it the member name button or "Computer"
with the mode tag, `ss-tag ss-tag-dashed` "Autopick" when it is on, and "{7}
picks. {3} of {10} starters filled." Then
`RosterPanel` (6.6) with h4 "Starters", "Bench" and "Rookie picks". The
reader's h3 row is `ss-row-mine` and ends with a visible "(You)". A flex or
superflex starter also shows its position chip. When a redraw takes the focused
row away, focus stays inside that team: the nearest earlier pick, else the
team's heading or summary.

Below `md` each team is a native `details`, the reader's open. The `summary`
(`min-h-11`) holds the seat number and team name only. The member name button,
mode tag, Autopick tag and pick count are the first line of the body. "Open all
teams" and "Close all teams" sit above the list.
No picks yet: "No picks yet."

## 9. Injury flag (`injury-flag.tsx`, MD-T101)

`InjuryFlag({ name, injury, size = "inline" })`. Renders nothing when
`injury.level` is null. Words come from `lib/mock-draft/injury-words.ts`
(pure, tested), which calls `injuryWords(status, 0, false)` in
`lib/injury-reserve.ts` for the status.

| Level | Shape, 16 px SVG | Colors | Name |
| --- | --- | --- | --- |
| 1 | outlined square, thin plus | stroke `ink-subtle` | "Hurt now" |
| 2 | solid diamond, plus | fill `lamp`, edge and plus `on-lamp` | "Repeat injuries" |
| 3 | solid octagon, 2 px edge, thick plus | fill `flare`, edge `ink`, plus `on-flare` | "High risk" |

Three outlines, three fills: the level reads with no color, in forced colors
too (`forced-color-adjust: auto`, strokes `CanvasText`).

Sentence, in this order: level name. Reason. Current status.

- Level 1: "Hurt now. No pattern of missed games. {Listed as questionable,
  ankle. Listed this week.}"
- Level 1, limited history: "Hurt now. Limited injury history. {Listed as out,
  knee.}" "No pattern" is said only with two or more seasons of data.
- Level 2: "Repeat injuries. Missed games in 2 of the last 3 seasons: 4 in 2025,
  2 in 2026. {Not hurt now.}"
- Level 2, a season that was not counted has a missed game: "Repeat injuries.
  Missed 9 games over the last 3 seasons: 4 in 2024, 4 in 2025, 1 in 2026.
  {Not hurt now.}"
- Level 3, all three seasons: "High risk. Missed games in each of the last 3
  seasons, 14 in total. {Listed as out, knee. Listed since Dec 3.}"
- Level 3, by total: "High risk. Missed {16} games to injury over the last 3
  seasons. {Not hurt now.}"

Which seasons count comes from `InjuryInfo.seasonsMissed`, counted on the server
at the admin's threshold: they are that many seasons with the most games missed.
The words never apply a threshold of their own.

The current status part, for a player who is hurt now:

- The `injuryWords` text, or the raw status when that is null, then the body
  part after a comma. The body part is left out when null.
- Then the date, from `InjuryInfo.startedOn`. Within the last 7 days: "Listed
  this week." Earlier: "Listed since {Dec 3}.", with the year when it is not
  this year. When `startedOn` is null, in the future or not a real date, this
  sentence is left out.
- `startedOn` is a plain date. Pass `${startedOn}T12:00:00Z` to
  `formatEasternShortDate` or `formatEasternDate` in `lib/datetime.ts`. The bare
  date is read as midnight UTC and would print the day before.

SUS, NA, DNR and COV are not injuries. They never set a level and never read as
"Hurt now". A flag that shows for injury history then ends "Not hurt now." In
the player card they appear as the status only.

Control: `button type="button"`, `aria-label` "Injury, {player}. {sentence}",
`relative inline-flex h-7 w-7 items-center justify-center`; in the player card
`h-11 w-11`. `aria-expanded` is not used.

Tooltip follows `InfoTooltip`: opens on mouse hover, focus and tap. It closes on
Escape through `useTooltipDismiss` (which stops the dialog closing too), on
blur, or 150 ms after the pointer leaves both flag and bubble. While the flag
has focus, the pointer leaving does not close it.

The bubble is `aria-hidden`, `bg-ink text-ground px-3 py-2 text-sm w-60`, with
`border border-ink` (seen only in forced colors) and a clear `::before` strip
across the 8 px gap to the flag so the pointer can reach it. The
board scrolls, so the bubble goes through a portal with `position: fixed`,
placed from the flag's box, kept 8 px inside the screen and flipped above when
there is no room below. It is moved with the flag on scroll and resize, and
closed by scrolling only when the flag has left the screen or its scroll box.
`z-[60]` so it clears a dialog.

`useTooltipDismiss` in `components/info-tooltip.tsx` treats a press outside
`triggerRef` as a dismissal, and a portal bubble is outside it. MD-T101 gives it
an optional second ref for a bubble in a portal. Callers that pass one ref do
not change.

Inside a `ss-row-mine` cell keep the fills and give the level 1 stroke
`currentColor`.

## 10. Player card and member card

### 10.1 Player card (`player-card.tsx`, MD-T066)

`SlideUpDialog` with `labelledBy` the h2, `closeLabel` "Close {name}". An
announcer outlet (13.1) is its first child. Order:

1. `.band -mx-6 px-6 py-5 flex gap-4`: photo 96; h2 `ss-display text-4xl` name;
   chip and `NflLine long`; "Age {29}, season {9}" (rookie: "Age {22},
   rookie"); level flag with its name beside it when set.
2. `dl grid-cols-3`: "{2026} finish", "Points per game", "Total points",
   `SECONDARY_FIGURE`.
3. h3 "Beats his projection": `ss-display text-[76px] text-accent leading-none`
   "62%", text "of {41} projected weeks", bar `ss-bar` aria-hidden, help "He met
   or beat his projected points in those weeks." Null: "Not enough games yet"
   at `text-lg`, no bar. On day paper accent is violet, which passes.
4. h3 "Past seasons": `table.ss-table`, caption sr-only "Last three seasons",
   columns "Season", "Games", "Points", "PPG", "Finish". A missed season: "Did
   not play" across the four cells. Rookie: "No NFL seasons yet."
5. `InjurySection` (`injury-section.tsx`, MD-T101): h3 "Injuries"; "None
   reported" or the current status part of section 9, or "Not available" when
   the injury data is null (not loaded; the header flag reads the same value,
   and a pool entry with no injury means none reported); table "Season",
   "Games missed"; key: "Grey square: hurt now. Yellow diamond: repeat injuries.
   Red octagon: high risk."; "Limited history. We have fewer than two seasons of
   injury reports for him." when flagged.
6. h3 "Dynasty market": "For {Superflex}.", then `dl grid-cols-3`
   "{source display name} value" (null "No market value"), "Dynasty rank"
   "QB4", "Sleeper ADP". Under the Past seasons table: "PPG is points per
   game." (the table's description) and "Points use {Superflex} scoring.";
   seasons run oldest first. With no week count, block 3's help reads "How
   often he met or beat his projected points."
7. Actions, `sticky bottom-0 bg-ground border-t border-line py-3 flex gap-3`:
   "Draft" (lamp, same rules, its own reason line above it), "Queue" (outline,
   as in 6.4). The reason line reads "Your turn. You can draft him now." or
   "Picking for {Team 4}. You can choose him now." Controls above this row get
   `scroll-mb-48`, because the page's
   scroll padding does not reach a dialog's own scroll box. Drafting from the
   card closes the card too, then focus follows 6.4.
8. Link "Full profile" `ss-link min-h-11`, new tab, sr-only " of {name}, opens
   in a new tab".

The header, chip and name come from the pool at once. The rest loads: "Loading
his numbers" in place of blocks 2 to 6; a load that works announces nothing (the
reader is on the Close button and reads on). Failure: "His numbers did not
load.", spoken every time, with "Try again", which speaks the loading words.
The confirm step closes without sending when the pick number, turn or team
changes, or he is taken: "{Name} was just taken. Pick someone else.", the new
turn's reason, or "That pick did not go through. Try again."; nothing for a
watcher, a finished draft or a pick made for the reader. If he is drafted while the card is open, the Draft row becomes
"Drafted by {Team 7}, pick 18." and a focused button hands focus to the h2.
Pronoun: the site's player copy uses "he" and "his".

### 10.2 Member card (`member-card.tsx`, MD-T068)

Same dialog. `.band` top: avatar 96 through `ImageWithFallback` (fallback: the
initial, `ss-display text-[56px] border border-line`), h2 name `ss-display text-4xl`, badge
line, "Member since {March 2026}" (the server sends the words). The avatar
address is on our own site, never a storage address. Then h3 "About" with the bio as plain text
(left out when empty) and h3 "In this room": "Team {8}. {2} picks so far." or
"Watching." The shell supplies the pick count. For the owner or a moderator:
"Mute in this room" (outline; confirm in 11.3, opened through an `onMute`
prop), and once muted the same button reads "Unmute in this room"
(`onUnmute`). Only they see "Muted in this room." Loading: "Loading". Failure:
"This card did not load.", spoken, with "Try again". The card is asked for by seat number, or
by the per-room member key for a watcher (section 21).

## 11. Chat and log (`components/mock-draft/chat/`, MD-T071, T073)

h2 "Chat and log" (sr-only h2 "Log" alone when chat is off).

### 11.1 Tabs

`div role="tablist" aria-label="Room channels"` of `button.ss-seg role="tab"`:
"Chat", "Log". Arrow keys, Home and End move and select; with Alt, Ctrl, Meta or
Shift they are left to the browser. Panels
`role="tabpanel"`. The Log panel has `tabIndex={0}`. The Chat panel does not:
the message list inside it already has one stop. With chat off there are no tabs,
only the log.

### 11.2 Chat

- A sender is known by the per room `senderKey` on each message, never by seat
  number. The reader's own lines are those whose key is theirs.
- List: `div role="log" aria-live="off" aria-label="Chat messages" ss-scroll
  overflow-y-auto`, holding `ol role="list"`. The live setting is off here
  because the room announcer speaks; otherwise lines would be read twice.
- One tab stop: the newest line, or the line last used, has `tabIndex={0}`.
  Every other line and every button and name inside a line has -1. Up and Down
  move between lines, Home and End go to the first and last. Under the list, and
  as its description: "Use the up and down arrow keys to move between messages.
  Enter opens a message's actions." With no lines the list itself is the stop.
- Message: 32 px initial tile (violet for the reader's own, a line border and ink
  letter for others), then one paragraph with `MemberNameButton`, a space and the
  time `text-xs text-ink-subtle` ("8:42 PM EST" through `lib/datetime.ts`, with
  the date in front for a line not from today), then the text as plain text
  `break-words whitespace-normal dir="auto"`.
- Actions (`message-actions.tsx`, MD-T073): a "More" 44 px icon button named
  "More about {Jo}'s message, 8:42 PM EST" (`aria-haspopup="menu"`) opens a
  `role="menu"` in place, named "Actions for {Jo}'s message, 8:42 PM EST":
  "Report", for the owner and moderators "Remove message", "Mute {Jo}" or
  "Unmute {Jo}", then "Open {Jo}'s card". Report, Remove and Mute are described
  by the message text. Enter on the line opens it; arrows, Home and End move in
  it; Escape and Tab go back to the line. Choosing an item puts focus on the line
  first, so a dialog returns there. On a system line Enter opens the player.
- System line (name null), shown and never spoken (13.1): no tile, `text-sm text-ink-subtle`: "Pick 18: {Team 7} drafted
  {Ashton Jeanty}." and the owner lines of 12.4. The player name in it is a
  `PlayerNameButton`.
- Stays at the newest line when the reader is already there and no line has
  focus. Otherwise a button "{3} new messages" appears above the field and goes
  to the first new one.
- Form: label "Message" (visible), `input.ss-field maxLength=280
  autoComplete="off"`, "Send" violet. Described by "Press Enter to send. Up to
  280 characters. One line only.", or under 40 characters left "{32} characters
  left". `aria-invalid` after an empty or filtered message. After sending, the
  field clears and keeps focus; "Sent." Answers to the reader's own actions are
  spoken ahead of anything waiting.
- Empty: "No messages yet. Say hello." A history that could not be read is said
  above the list; lines already loaded stay.

| Refusal | Text under the field, also announced |
| --- | --- |
| Rate limit | "You are sending messages quickly. Wait a few seconds." |
| Word filter | "That message has a word we do not allow. Change it and send again." |
| Muted | "You are muted in this room." and, for a reader who can draft, "You can still draft." |
| Failed | "We could not confirm that your message was sent. Try again." |

The text stays in the field on every refusal. Unsent text, the state of a send,
the scroll place and the unread count live in room state (5.3), so they survive a
change of view.

### 11.3 Report, remove, mute (`moderation-confirm.tsx`, MD-T073)

- Report: ConfirmDialog "Report this message?", "FF Beacon staff will read it.
  {Jo} is not told.", "Report", "Cancel". Then "Reported. Thank you." and the
  item reads "Reported", aria-disabled.
- Remove: "Remove this message?", "Everyone in the room stops seeing it.",
  "Remove" (danger). The line becomes "Message removed."; focus goes to it. If
  someone else removes it while a confirm is open, the confirm closes: "That
  message was already removed."
- Mute: "Mute {Jo}?", "They can still draft but cannot send messages in this
  room. You can undo this.", "Mute" (danger). Mute acts on a message id; the
  server works out who. Their lines read "Message from {Jo} hidden. {Jo} is
  muted." with "Show" and "Unmute {Jo}".
- Unmute: no confirm. "{Jo} can send messages again." Also on the member card.
- A confirm chosen while a request is running closes and says "Still working on
  the last one. Try again in a moment."

### 11.4 Log

Help above the list, as in 7.2: "2.06 is round 2, pick 6. The number in brackets
counts from the first pick." Then `ol role="list"`, newest first, no
`role="log"`: `ss-fig` "2.06 (18)", photo 28,
"{Team 7}: {Ashton Jeanty}, RB, LV", the name a `PlayerNameButton`, the team
logo 16 px before its code. "(changed)" after a changed pick. Rookie
pick: "Sam: 2027 Rookie Pick 1.01". Picks made by a timer or the owner add
"(time ran out)" or "(picked by the owner)". Empty: "No picks yet."

### 11.5 Chat toast (`use-chat-toasts.ts`, MD-T072)

Shown when a chat line from someone else arrives and the chat list is not on
screen (IntersectionObserver, or it is not drawn). System lines show none. Title `MemberName`, body
the text. Speech is separate: the room announcer reads the line under the chat
setting in 13.3, whether or not a toast shows. The hook is given the messages,
the list element and a `renderTitle(message)` callback from the shell; it
returns the unread count and imports no other room part. The shell keeps the
list element in state through a callback ref (null when it is not drawn), so a
change of tab or a late first draw is seen.

## 12. Owner controls (`owner-controls.tsx`, MD-T058)

### 12.1 Dialog

"Room controls" opens a `SlideUpDialog`: h2 "Room controls". Each block an h3
and rows of outline buttons with a one-line help under each.

| h3 | Buttons and help |
| --- | --- |
| "Clock" | "Pause" / "Resume"; "Restart this pick's clock" "Gives {Team 7} the full time again."; then "Time per pick", "When time runs out" and "Computer speed", see below |
| "This pick" | "Pick for {Team 7}" "You choose the player."; "Let the computer pick" "Picks for {Team 7} now." Help: "Only the team on the clock can be picked for." |
| "Fix a pick" | "Undo last pick" "{Ashton Jeanty} goes back to the list."; "Choose a pick to fix" |
| "Teams" | one row per team: name, "Autopick" switch (`AdminSwitch` pattern, `role="switch"`, name "Autopick for {Jo}"), "Open this seat" "The computer takes over {Jo}'s team.", "Make room owner" |
| "Room" | "Close the room" (flare) |

While the draft is live the last three clock settings are plain text rows ("Time
per pick: 1 minute", "When time runs out: Autopick", "Computer speed: 2
seconds") with the line "Pause the draft to change these." While it is paused
they are a select, the two tiles of 3.3 and a select, then the button "Save clock
settings". The three controls change nothing until that button is pressed, which
sends only what differs. With nothing changed the button is `aria-disabled` and
says "Nothing has changed." A native select or radio still changes with
`aria-disabled`, so they are never drawn that way. Times use the words of 0.5.

"Restart this pick's clock" works live and paused. After it succeeds, polite:
"The clock was restarted." After a settings save that leaves the time per pick
alone, polite: "Saved." While an autopick switch saves, the word beside it reads
"Saving". If the person in a seat changes while its confirm is open, the confirm
closes, polite: "That team changed. Nothing was done."

A member with `mock_draft.manage_rooms` who does not own the room sees the same
"Room controls" button, with only "Pause" / "Resume" and "Close the room".

### 12.2 Picking for a team (`acting-banner.tsx`)

There are two ways in.

Automatic. When "When time runs out" is Wait and an empty team is on the clock,
the owner is put in picking mode for that team at once. There is no dialog to
open and focus does not move. The banner shows in the Draft view and the tray,
with h3 "Picking for {Team 4}", help "Pick 18 overall. Choose from the list." and
no "Cancel". Draft buttons are enabled and read "Choose". Choose gives the
player at once with no confirm, even when "Ask before I draft" is on, because the
owner may make most of the picks in the room; "Undo last pick" takes one back.
The mode ends when the pick is made. Focus goes to the h3 "Available players",
as after an own pick, and the next empty team starts the mode again. Assertive:
the empty team line in 13.2. A room paused in this state shows the Paused reason
line and enables nothing until it resumes.

By hand. "Pick for" or "Change the player" closes the dialog, opens the Draft
view and shows the banner: `.band border-l-8 border-lamp p-4` above the reason
line, with h3 (`tabIndex={-1}`,
focused) "Picking for {Team 4}" or "New player for pick 2.06", help "Pick 18
overall. Choose from the list.", button "Cancel". Draft buttons are enabled and
read "Choose". Confirm: "Give {Lamar Jackson} to {Team 4}?" "Choose" "Go back".
Cancel returns focus to "Room controls".

### 12.3 Fix a pick

Dialog h2 "Fix a pick": label "Pick", select of made picks, newest first ("2.06
(18) {Team 7}: {Ashton Jeanty}"). Actions with help:

- "Change the player" "{Ashton Jeanty} goes back to the list."
- "Remove this pick" "{Team 7} picks again, then the draft carries on from where
  it was."
- "Rewind to here" "Removes this pick and the {4} after it." With one later pick,
  "Removes this pick and the one after it." With none, "Removes this pick."

The dialog keeps the pick it opened on. If that pick is removed, no actions are
drawn until another is chosen, and, polite: "That pick was removed. Choose
another." A live draft is paused before the dialog opens.

Help at the top: "The draft pauses while you fix a pick." While paused the owner
also gets an "Edit" outline small button in each made board cell and list row,
named "Edit pick 18", which opens this dialog on that pick. The board parts take
it as an `onEditPick` prop.

After a fix, polite and as a line in the dialog's place at the top of the view:
"The draft is still paused. Press Resume when you are ready."

Confirms (`ConfirmDialog tone="danger" focusCancel`): "Remove pick 18?" with body
"{Ashton Jeanty} goes back to the list. {Team 7} picks again.", "Rewind
to pick 14?" with body "This removes {5} picks. The players go back to the
list.", "Open {Jo}'s seat?", "Make {Jo} the room owner?" with "You lose these
controls.", "Close the room?" with "The draft ends for everyone and there are no
results.". Undo last pick has no confirm.

### 12.4 Lines spoken and written to the chat

"{Michael} paused the draft." "The draft is on again." "{Michael} picked {Lamar
Jackson} for {Team 4}." "{Michael} changed pick 18 from {A} to {B}." "{Michael}
removed pick 18." "{Michael} went back to pick 14." "{Michael} set the clock to 1
minute." "{Michael} turned on autopick for {Jo}." "{Jo} is now the room owner."
"{Michael} closed the room." On failure: "That did not work. Nothing changed."

The spoken line is made in the browser from the room event, which carries the
name of whoever acted (`actorName`). The chat system line is the same words for
the screen only. More forms: "{Michael} turned the clock off." "{Michael} turned
off autopick for {Jo}." To the person concerned: "You are now the room owner.",
"{Michael} turned on autopick for you.", "{Michael} picked {A} for you." Undo
reads as a removed pick. With no name: "The room owner". When the room paused or
closed itself: "The draft is paused.", "The room is closed."

A member put on autopick after two misses sees a `.band` line above the list
(`room/autopick-notice.tsx`):
"The computer is picking for you. Press any Draft or Queue button, or take
back control here." with "Take back control". Assertive once: "You missed two
picks. The computer is picking for you." That line is said only when the two
misses just happened, not when the owner switched autopick on. After "Take back
control" succeeds, focus goes to the h3 "Available players", polite: "You are
picking again."

## 13. Announcements (`room-announcer.tsx`, MD-T057)

### 13.1 How it works

- `RoomAnnouncerProvider` holds a stack of outlets. Each `AnnouncerOutlet`
  renders two sr-only regions, `aria-live="polite"` and `aria-live="assertive"`.
  Only the newest outlet on the stack gets text.
- Why a stack: an open dialog is `aria-modal`, and some screen readers ignore a
  live region outside it. Every room dialog renders an outlet, so the draft
  keeps talking and nothing is read twice.
- The outlet is chosen when a message is spoken, not when it is queued.
- A new outlet gets its first text at least 150 ms after it mounts. A live
  region that appears already holding text is often silent.
- When an outlet unmounts, unspoken messages go to the next outlet. A message
  written to it within the last second was not heard, so it is said again in the
  next outlet, unless it is out of date by then. Any other spoken message is
  never sent again.
- Speech comes from room events (`linesForEvent`) and state reads
  (`linesForSnapshot`, 13.6). A chat system line is display only and is never
  spoken, so a room with chat off sounds the same.
- Repeat text: each region uses two alternating nodes, as `useAdminAnnouncer`
  does. `aria-atomic="true"` is on each node, four nodes in an outlet.
- `SlideUpDialog` and `BottomSheet` content renders an outlet as its first
  child. `ConfirmDialog` takes it through the optional `announcer` prop MD-T057
  adds, drawn beside the description and not inside it: the description is the
  dialog's `aria-describedby` target, and status text must not become part of
  it.
- Each channel says one message at a time and waits 700 ms plus 60 ms per
  character of the message just spoken. An urgent message does not wait for a
  polite one. A polite one waits until the urgent ones have been heard.
- Polite order: notices first, then picks (with the 3RR and finished lines,
  which follow their pick), then chat. In a fast draft a chat line that has
  waited 20 seconds is let in between two pick lines. A line that ranks above
  chat does not wait out the pause after a chat line.
- If more than two chat lines are waiting, they are replaced with
  "{6} new chat messages." Removed and muted messages are taken out of what
  waits and out of that count. A message is spoken at most once.
- If more than two pick lines are waiting, replace them
  with "{8} picks made. Latest, pick 26, Team 2: {name}, {running back}."
- One line per pick, first match wins: time ran out on you; you drafted; the
  owner picked for you; the owner's pick for a team (12.4), which counts as a pick
  line and follows "Read picks aloud"; the normal pick line.
- The two turn messages in 13.2 clear waiting pick lines, and say the last pick
  themselves, so that pick gets no other line. A newer turn message also replaces
  an older one still waiting, and any waiting clock warning.
- A pick, a pause, a removed pick or a closed room takes out waiting turn
  messages, clock warnings and "You pick next." A removed pick also takes out
  waiting pick lines. "Time ran out" is always kept. Chat lines are otherwise dropped
  only when removed, muted or turned off. Turning picks or time warnings off drops their
  waiting lines too.

### 13.2 Strings

| Event | Channel | Text |
| --- | --- | --- |
| Draft starts | assertive | "The draft has started. You are team 6. Pick 1, {Team 1}." On the clock first: "The draft has started. You are on the clock. Pick 1. 1 minute." Watching: "The draft has started. You are watching. Pick 1, {Team 1}." |
| Your turn | assertive | "You are on the clock. Pick 19. 1 minute. Last pick: {Ashton Jeanty}, {running back}, to {Team 7}." |
| Empty team with Wait on, to the owner | assertive | "{Team 4} is on the clock. You pick for them. Pick 18. Last pick: {Malik Nabers}, {wide receiver}, to {Jo}." |
| Pick made | polite | "Pick 18, Team 7: Ashton Jeanty, running back." |
| Rookie pick | polite | "Pick 16, Sam: 2027 rookie pick 1.01." |
| Next up | polite | "You pick next." |
| Round 3 with 3RR | polite | "Round 3, third round reversal: {Team 12} picks first." |
| 30 and 10 seconds, your turn | assertive | "30 seconds left." "10 seconds left." |
| Time ran out on you | assertive | "Time ran out. {Name} was drafted for you." |
| Chat | polite | "{Jo}: {text}", or "{6} new chat messages." |
| Paused, resumed, changed, removed, autopick, new owner | polite | 12.4 |
| Finished | polite | "The draft is finished. Results are ready." |
| Room closed | assertive | "{Michael} closed the room." |
| Catch-up after a gap | see 13.6 | 13.6 |
| Your team was opened | assertive | "The room owner opened your team. You are watching now." |

- The time in "Your turn" is `pickTimerWords`, or "No time limit." When some of it
  is already used (a resumed draft, a state read) it is the time left: "12 seconds
  left."
- "Last pick" is left out when nothing has been picked, or when "Read picks
  aloud" is off and the last pick was not the reader's own. A rookie pick reads "Last pick: 2027 rookie pick 1.01, to
  {Sam}."
- "You pick next." is joined to the pick line. It is spoken alone when "Read
  picks aloud" is off or the pick is not near.
- The 3RR line follows the last pick line of round 2. It never says "picks
  again": round 2 ends with team 1 and round 3 starts with the last team.
- "Your team was opened" is said only when the owner opened it, never when the
  member left.
- Skip a clock warning when the timer is not longer than that warning. Each is
  said once per pick, and again only when the pick gets its time back.
- An event in this table that is also in 12.4 is spoken once, in this form.
- A name that ends in a period gets no second one.

### 13.3 Settings

"Settings" opens a dialog, h2 "Your room settings", help "These change this room
for you only." Radio groups in plain rows (`min-h-11`, native radios,
`accent-violet`), saved on change, polite "Saved."

- "Read picks aloud": "Every pick" (default), "Only when my turn is near", "Off".
  Near means three picks away or fewer.
- "Time warnings on my turn": "On" (default), "Off".
- "Read chat aloud": "All messages" (default), "Only when chat is closed",
  "Off". Closed means the Chat view is not the open view. Chat in the side
  column counts as closed for speech.
- "Shift and R shortcut": "On" (default), "Off". Help: "Reads the room aloud.
  The Read the room button always works." WCAG 2.1.4 asks for a way to turn a
  letter shortcut off.
- Checkbox "Ask before I draft", default on. Help: "Shows one more step, so a
  slip does not cost you a pick."
- Fixed line: "Your turn is always read aloud."

### 13.4 Read the room

Port `RoomSummary` from `app/tools/on-the-clock/draft-extras.tsx` (Shift and R,
ignored in fields that take typing and while the key is held), sending its text to the announcer. Button "Read the room"
outline small, beside it "or press Shift and R", which is hidden when the
shortcut is off in 13.3. Text:

"{You are} on the clock, pick 19, round 2. 42 seconds left. Last three picks:
18, Ashton Jeanty to Team 7. 17, Malik Nabers to Jo. 16, 2027 rookie pick 1.01
to Sam. Your next pick is 31, in 12 picks."

Variants: "No timer.", "The time left is not known.", "The draft is paused.", "No picks yet.", "You have no
picks left.", "You are watching."

### 13.5 When someone else changes the screen (MD-T051, T052)

These keep focus from falling to the page body. An open dialog that no longer
applies closes first, then the rule runs in `useEffect` (0.7).

- Someone takes the seat whose "Take this team" button has focus: focus the next
  "Take this team", else the h2 "Teams". Polite: "{Jo} took team 8."
- The draft starts: if focus was in the lobby, focus the h2 of the Draft view.
- The draft finishes: if the focused control is removed, focus the "See results"
  link in the band.
- The room is closed: focus the notice h1.
- The member's team is opened by the owner: if the focused control is removed,
  focus the h2 of the open view.

The words for the last four are in 13.2.

### 13.6 Catching up after a state read (MD-T052)

After every state read (polling, a version gap, a reconnect, a tab waking) the
shell says `linesForSnapshot(before, after)`: the room as it was held and as it
was read. Two equal reads say nothing. In order:

- A changed status: "The draft is paused." "The draft is on again." "The room is
  closed." or the start or finished line of 13.2.
- "You no longer have a team. You are watching now." "You are now the room
  owner."
- Picks taken back or replaced: "Pick 18 was removed." "The draft went back to
  pick 14." "Pick 18 is now {A}, to {Team 7}." "{3} picks were changed."
- The reader's own picks, whatever the settings: the line of 13.2 for one, or "{2}
  picks were made for your team. Latest, pick 30: {A}." The computer's pick for
  them reads "{A} was drafted for you."
- The turn message, if it is now the reader's turn and was not before. If not, one
  line for the other picks under "Read picks aloud": the normal line for one, or
  "{8} picks made. Latest, pick 26, ..."

On the first read of a page `before` is null, and only a turn that is already the
reader's is said.

## 14. Results (`/mock-draft/[code]/results`, MD-T059)

`components/mock-draft/results/`. DOM order:

1. `PageMasthead`: eyebrow "Mock draft results", title room name, description
   "{12} teams, {20} rounds, {Superflex, TE premium}. Finished {December 30,
   2026}. Values from {source}." (the last sentence is left out when no source is
   stored), actions "Run it again" (lamp; opens /mock-draft/new?from={code}.
   For the room's owner or a drafter, setup is filled with every setting of
   that room, checked again against what a new room accepts, and never a name,
   a person, a team order or a code. Setup says "Filled in from your last
   draft: {settings}.", adds "No longer allowed, so back to the usual setting:
   {settings}." and "That draft's format is no longer offered, so check the
   format." when they apply, and announces it once. Anyone else gets the plain
   form. A failed read says "The settings from that draft did not load. Check
   each step before you create the room." A lapsed sign-in keeps from),
   `CopyTextButton` label "Copy results", noun "Results", ariaLabel
   "Copy results: the draft as plain text".
2. For a drafter, `.band` hero: h2 kicker "Your draft"; grade `ss-display
   text-[72px] text-accent sm:text-[96px]` with sr-only "Grade "; "{2nd} of {12}
   teams. Best value: {name}, pick {55}."; "What the grade means" link to block 3.
   A grade is always printed in words as one text node, "A minus", "B plus"
   (`gradeWords` in `lib/mock-draft/grade-words.ts`), because many screen readers
   skip a lone hyphen. The copied text uses the same words.
3. h2 "Draft grades". Help, three lines: "Each grade compares a team with the
   others in this room. It does not predict wins."; "It compares the value of each
   player with what that pick usually costs by Sleeper ADP, the average spot where
   a player is drafted. Rookie picks count too. When projections are out, so do the
   starting lineup and how often starters beat their projections."; "An average
   team scores about 50 out of 100, which is a D plus." With no rookie pick
   drafted, the second line drops "Rookie picks count too." and ends "When
   projections are out, the starting lineup and how often starters beat their
   projections count too." Rows follow `DraftGrades` (`app/tools/on-the-clock/draft-grades.tsx`): native
   `details`, grade `ss-display text-3xl` as the one text node in the summary
   (drop that file's aria-hidden copy), sr-only suffix " grade", "{Team 4, Jo}",
   mode tag, "{3rd} of {12}, {84} out of 100", and "Details", which hides when
   open. Inside: the review, then a list labeled "What went into the grade", each
   part with "{80} out of 100, {28}% of the grade" and a bar, then "Left out:
   {part}. {reason}". Trades are never listed, and rookie picks only when some were
   drafted. With grading switched off the three help lines are left out and the
   block says "Draft grades are switched off right now." Last, the team's saved picks as a table: "Pick", "Player", "Rank",
   "Value", caption "Picks by {name}, with {source} rank and value from when the
   draft started." A rookie pick has one cell across the last two columns, "Not
   saved for rookie picks". Not loaded: "Grades could not be loaded. Refresh the
   page to try again."
4. h2 "Best starting lineups", help "Points a week each team's best lineup
   is projected to score. An empty spot counts the best player nobody drafted."
   Chart, in the order of the engine's own rank: `div role="img"
   aria-label="{Team 7} leads with 142.3 points a week. {Team 4, Jo} is last with
   118.0."` of `Bar` rows, all aria-hidden inside, then `details` "Show as a
   table": "Rank", "Team", "Points a week", "Lowest scoring spot" in
   words ("Running back", "Team defense"). No projections: "No projections for this format, so
   lineups are not graded." in place of the chart. Not loaded: "Lineup rankings
   could not be loaded. Refresh the page to try again."
5. h2 "Draft board": the table and list of section 7, with no tray and no live
   state.
6. h2 "Teams": section 8. Computer teams keep their mode tag.
7. `ShareStrip`, for a reader who had a team:

   | Prop | Value |
   | --- | --- |
   | `id` | "mock-draft-share" |
   | `heading` | "Share" |
   | `helper` | "Copy a picture of your draft, or a link to this page. People need a free account to open the link." |
   | `imageHref` | `/mock-draft/{code}/results/image?seat={n}` |
   | `imageDescription` | "{Your team name}'s mock draft grade and starting lineup." |
   | `imageAriaLabel` | "Copy image: your draft grade and lineup, as a picture on the clipboard" |
   | `imageLinkFallback` | false: only members may open the picture, so its address is never copied. A browser that refuses the picture reads "Picture not copied" and "The picture could not be copied. Try again, or use another browser." |
   | `pageHref` | `/mock-draft/{code}/results` |
   | `pageNoun` | "Results link" |
   | `pageAriaLabel` | "Copy page link: a web address for these draft results" |

   A reader who had no team gets h2 "Share" and one `CopyLinkButton` to the page.

The grades and the lineup ranking are worked out once, when the draft ends and
before the player pool is deleted, and stored with the room, so they never change
later (`lib/mock-draft/server/finish-room.ts`). The page reads them through
`readRoomResults` in `read-results.ts`.

A signed-out visitor gets the band of section 15 with kicker "Mock draft
results", h1 "Sign in to see these results", "You need an FF Beacon account to
see mock draft results. Sign in or create a free account." and "You will come
back to this page after you sign in." A failed read: h1 "These results did not
load", "Check your connection and try again.", "Try again".

Results have no end date (plan 21.2), so the page never mentions one. Not
finished yet: "This draft is still going." with "Open the room". Not found: the
closed room notice of 5.4.

Player names here are links to `/players/[slug]` when a slug is known, plain
text otherwise (`PlayerNameButton` with `href`, 0.4). The page looks up slugs and
photo ids from the `playerId` saved with each pick. The room's player card is not
used
after the pool is deleted, and there is no card host, so member names are plain.

Copied text, plain lines: room name; format, teams and rounds; then per team
"Team 1, {name} ({B plus})", or "(grade did not load)" or "(not graded)", and "1.01 {player}, {pos}, {team}" lines; last line
the page address.

Share image (`app/mock-draft/[code]/results/image/route.tsx`, 1200 by 630):
`OG_ROOT_STYLE`, `OgAccentBar`, `OgBrandMark` from `lib/og/brand.tsx`. Mono line
"MOCK DRAFT", room name (display, fitted with `fitText`), left: grade at 220 px
in lamp, "{2nd} of 12"; right: up to 10 starters, slot in mono and name; footer
"ffbeacon.com/tools/mock-draft". No player photos, no other member's name. The
default room name holds the owner's name, so the image draws "Mock draft" in its
place when the member in that seat is not the owner and the room name is still
`defaultRoomName()` (`lib/mock-draft/settings.ts`).

## 15. Invite notice for signed-out visitors (`invite-notice.tsx`, MD-T061)

`/mock-draft/[code]` with no session. No room detail, whether or not the code is
real. Metadata title "Mock draft invitation", noindex.

`PageBody` > `section aria-labelledby .band p-6 sm:p-14 max-w-3xl`: beacon mark
56 px `alt=""`; kicker "Mock draft invitation"; h1 `ss-display
text-[clamp(36px,5vw,60px)]` "You are invited to a mock draft"; `text-[17px]
text-ink-muted` "You have been invited to a mock draft on FF Beacon. Sign in or
create a free account to join."; buttons "Sign in" (lamp) and "Create a free
account" (outline), both to the login page with `next=/mock-draft/{code}`,
`prefetch={false}`; line "You will come back to this page after you sign in." Buttons stack full
width below `sm`.

## 16. Landing page and ways in (MD-T062)

`/tools/mock-draft`: public, indexed. Follow `app/tools/on-the-clock/page.tsx`
for metadata, JSON-LD, `PageBody` and `PageMasthead`.

- Metadata title "Dynasty Mock Draft Room". Description "Run a live dynasty
  startup mock draft with friends or computer teams, ranked by FF Beacon values
  that update every morning."
- Masthead: eyebrow "Tools", title "Mock draft with friends or on your own",
  description "Draft a dynasty startup in a live room. The computer runs any
  team nobody takes.", stats "Most teams in a room" "16", "Price" "Free", actions
  "Start a mock draft" (lamp) and "How it works" (outline, `#how`).
- Signed in: h2 "Your mock drafts". "Loading your mock drafts." Rows
  `ss-row`: room name `ss-display text-2xl` as the link (a finished room opens
  its results), one line, and a status tag "Live" (lamp), "Paused", "Lobby",
  "Finished". The line is "{Superflex}, {12} teams. Round {4}, pick {3}. Last
  active {Dec 30, 2026, 9:05 PM EST}.", "{Superflex}, {12} teams. Not started.
  Last active {time}." or "{Superflex}, {12} teams. Finished {time}." Empty:
  "You have no mock drafts yet." Failed: "Your mock drafts did not load. Check
  your connection and try again." and "Try again". Longer lists end "Only your
  latest open drafts are listed." or "Only your latest finished drafts are
  listed." Signed out: the start button goes to login with
  `next=/mock-draft/new`.
- h2 "Join a room": signed out, "You need a free account to draft." A "Room
  code" field, "Join room", and "Paste the room link, or type the code at the
  end of it."
- h2 "How it works", `ol` of four, number `ss-display text-5xl text-accent`:
  "Set up the room" "Choose the format, size and clock."; "Share the link"
  "Friends sign in and take a team."; "Draft" "Everyone sees each pick right
  away."; "See your grade" "Every team gets a grade. Yours comes with a picture to
  share."
- h2 "How the computer picks": `ul role="list"` of `ss-row` items with the plan
  9.3 points in one sentence each, and the one stamp of the feature (`ss-stamp
  ss-stamp-sm ss-stamp-accent`) "The pick" on the chosen player of a fixed
  example. The
  example is labeled "Example", with the line "These players are made up." Sentence
  at the end: "Until next season's
  projections are out, last season's points settle close calls."
- h2 "Good to know", `dl`: "Dynasty startup" ("The first draft of a dynasty
  league, where you keep your players from one season to the next."), "3RR"
  ("Third round reversal. Round 3 runs in the same order as round 2, then the
  draft goes back and forth as usual."), "ADP" ("Average draft position: the
  average spot where a player is drafted."), "Beat rate" ("How often a player
  scored at least what he was projected to score.") and "Superflex" ("A starting
  spot that takes a quarterback, running back, wide receiver or tight end.").
- Listings: "Practice a dynasty startup draft with friends in a live room. The
  computer drafts for any team nobody takes.", "Works with screen readers" (the
  preview card) and, in llms-full.txt, "The On The Clock draft helper, Manager
  Pulse, the Free Agent Finder and the Mock Draft Room need a free account."
- `FeatureList` pattern is not used.

Ways in:

- League Draft Room tab: in `draft-room.tsx`, after the view links' `ul`, a
  separate `a.ss-btn ss-btn-outline ss-btn-sm` "Mock draft" to
  `/mock-draft/new?league={id}`. It leaves the page, so it does not sit in the
  list of views; it shares the row on wide screens.
- On The Clock masthead actions: "Start a mock draft" (outline).
- `TOOLS_NAV` in `lib/site.ts`, after On The Clock: label "Mock Draft",
  description "Live dynasty startup drafts". Add a `SEARCHABLE_TOOLS` entry in
  the same file.
- `lib/nav-tree.ts`: `TOOL_ICONS` "users" ("timer" belongs to On The Clock), and
  the admin entry "Mock Draft Settings" beside "On The Clock Settings" (18.3).
- `lib/tools-catalog.ts`: the address in `ToolHref` and a `TOOL_CATALOG` entry.
- `lib/site-layout/default-settings.ts`: `IN_SEASON_TOOL_ORDER` and a homepage
  card (width 1, badge "new-tool", highlight "cyan"). `parse.test.ts` beside it
  checks that `TOOLS_NAV`, `TOOL_CATALOG`, both tool orders and the homepage
  cards run in the same order, so the tool follows On The Clock in all of them.
  Update that test's shipped order with a dated line, as its comment asks. The
  saved layout on the live site puts a tool it does not know at the end until
  the owner moves it in admin.
- `app/tools/page.tsx`: `TOOL_ICONS`, a full record over every tool, icon
  `Users`.
- `app/page.tsx`: `TOOL_CARD_CONTENT`, the same kind of record. Title "Mock
  Draft Room", description "Run a dynasty startup draft with friends in a live
  room. The computer drafts for any team nobody takes.", cta "Start a mock
  draft", icon `Users`.
- `lib/breadcrumbs.ts` "Mock Draft", `lib/bookmarks/icon.ts` "users", and
  `lib/sitemap/sections.ts` priority 0.6.

## 17. Phone layout (MD-T060)

- Order on screen: header (tags wrap), sticky band (message 24 px, time 34 px),
  the view, the bar. View links are `hidden lg:block`; the bar replaces them.
- Bar (`room-tab-bar.tsx`): `nav aria-label="Room views"`, five equal cells in
  the site bar's look (`min-h-14`, `border-t-4`, current `border-accent
  text-accent aria-current="page"`): "Draft", "Board", "Teams", "Chat", "Menu".
  Chat adds "{3} new" under the word. With chat off the fourth cell reads "Log".
  Menu opens the site drawer.
- It takes the place of the site tab bar; two bars must never stack. In
  `components/app-shell/sidebar-state.tsx` add `tabsReplaced` and
  `setTabsReplaced`. `MobileTabBar` becomes a wrapper that returns null while
  `tabsReplaced` is true. The room sets it on mount and clears it on unmount,
  and draws its own bar only while it is true. The Menu button takes
  `menuTriggerRef`. The room bar writes `--tab-bar-h` the same way. Lobby,
  notices and results keep the site bar.
- Draft view, under the reason line: two outline buttons side by side, "Queue
  ({2})" and "Lineup ({3} of {10})", `aria-haspopup="dialog"`. Each opens
  `BottomSheet hideAboveClass="lg:hidden"` with the panels of 6.6, an h2 and an
  announcer outlet (`draft/phone-sheets.tsx`). The queue sheet has its own reason
  line (6.1). Chat is its own view.
- Available list at 360 px: Order 28 px, Player fluid, actions 84 px stacked.
  Nothing scrolls sideways except the board's own box.
- Board: opens on Board; the List button is the one-row-per-pick layout. The
  tray sits above the bar.
- Search and filters: filters wrap to two lines; they never scroll sideways.
- Dialogs rise from the bottom (built in). The card's action row stays in view.
- A view under 480 px high: see 5.2.
- Check at 360 px, and at 200 and 400 percent zoom at 1280.

## 18. Admin pages

These follow the existing admin look: `h1 ss-display text-[clamp(40px,5vw,64px)]`
then `mt-4 max-w-2xl text-sm text-ink-muted`. `requireAdmin` first line.

### 18.1 Roles (`/admin/system/roles`, MD-T013, built)

Built. Do not make a second copy. One page holds the list and the forms, under
`app/admin/system/roles/`:

- `page.tsx`: h1 "Roles", the list, then h2 "New role" with an empty form.
- `roles-list.tsx`: h2 "All roles", one entry per role with its badge text and
  member count, "Edit" as a native `details` holding the form, and "Delete" with
  a confirm that names how many members have the role. A role that ships with the
  site has no Delete.
- `role-form.tsx`: name, short code, description, badge style, badge text, badge
  order, and one checkbox per permission from `PERMISSIONS`, in groups.
- `actions.ts`: create, update and delete. Every change is written to the audit
  table.

`app/admin/system/page.tsx` links to it.

### 18.2 Member roles (MD-T014, built)

Built as `app/admin/system/accounts/member-roles.tsx`, with
`role-actions.ts` beside it. `accounts-table.tsx` draws `MemberRoles` in the
`details` body of an account: the roles held, each with "Remove", and a labeled
select "Add a role to {account}" with "Add role". Its own status region says the
result. Do not make a second copy.

### 18.3 Mock draft settings (`/admin/mock-draft`, MD-T046, T028)

Copy `app/admin/on-the-clock/page.tsx` and its settings manager, with
`SettingsReadNotice`. Sections: "Feature" (switch "Mock drafts are on"),
"Limits" (open rooms per member, lobby hours, chat limits, days chat is
kept), "Computer picks" (each weight with a one-line help), "Computer team
plans", "Injury flags" (the three thresholds), "Rookie class" (year override,
help "Leave empty to use the calendar."), "Blocked words". Save bar text:
"Settings saved." / "Settings were not saved. Try again." Links to the two pages
below. MD-T062 adds the menu entry (section 16).

Blocked words: label "Blocked words", `textarea.ss-field rows=12`, help "One word
or phrase per line. Capital letters do not matter." "Save words". Polite:
"Saved. {42} words are blocked."

### 18.4 Chat reports (`/admin/mock-draft/reports`, MD-T073)

Copy `components/admin/guide-submissions-manager.tsx`: waiting and handled tabs,
one announcer, rows removed at once with a rollback on failure. Row: author
through `MemberName`, message in quotes, room name, "Reported by {n} people",
time, then "Remove message", "Mute in that room", "No action". Empty: "No
reports waiting." After an action focus goes to the next row's first button,
else the h1. Members with `mock_draft.moderate_chat` who are not admins act in
the room only; this page stays admin in this build.

### 18.5 Offer a board (MD-T082)

On a board page in My Rankings, beside `CommunityPanel` and in its look, only
for members with `mock_draft.publish_board`: `aside aria-label="Mock drafts"`,
switch "Offer this board in mock drafts", field "Name people see" (max 60,
default "{Name}'s Rankings"), help "Everyone drafting can use a copy. Rooms that
already use it keep their copy if you turn this off." Polite: "This board is
offered in mock drafts." / "This board is no longer offered."

## 19. Test hooks and checks for builders

- Unit tests: stat words (null words with no suffix), clock words, injury words
  (dates, a null date, SUS and NA), announcer queue (batching, the turn message
  carrying the last pick, chat never cleared, newest outlet only, an outlet that
  unmounts), dialogs that stack, focus keeper (row removed under focus, own
  removal ignored, hidden view), order control lock (no order change), automatic
  picking for an empty team, tab bar swap.
- Each screen by keyboard only: every action reachable, focus visible, nothing
  hidden under the band, tray or bar.
- Both editions: lamp never appears as text or a thin line outside a `.band`.
  Exception: `otc-onclock-cell`. The words "On the clock" in the cell carry the
  meaning.
- Search new copy for the banned words in the owner's writing rules.

## 20. Component inventory

Every file has one owner task. The first task that needs a shared file creates
it, and later tasks only import it. A task that needs a change in a file it does
not own says so in its report and stops there. Paths are under
`components/mock-draft/` unless they start with another folder.

### 20.1 New files

| File | Purpose | Task |
| --- | --- | --- |
| `components/member-name.tsx` | Name and badge | MD-T015 |
| `components/toast.tsx` | Toast stack | MD-T072 |
| `chat/use-chat-toasts.ts` | Chat toasts and unread count | MD-T072 |
| `room-announcer.tsx` | Provider, outlets, queue | MD-T057 |
| `announce-settings-dialog.tsx` | Your room settings | MD-T057 |
| `read-the-room.tsx` | Spoken summary | MD-T057 |
| `lib/mock-draft/clock-words.ts` | Time per pick in words | MD-T057 |
| `three-rr-tag.tsx` | 3RR tag, with or without its explanation | MD-T069 |
| `board/round-arrow.tsx` | Direction arrow and its words | MD-T069 |
| `lib/mock-draft/injury-words.ts` | Injury sentences | MD-T101 |
| `injury-flag.tsx` | Flag and tooltip | MD-T101 |
| `injury-section.tsx` | Injuries block of the player card | MD-T101 |
| `player-parts.tsx` | Photo, name button, tag, team line, open box | MD-T054 |
| `card-host.tsx` | Which card is open, and how to open one | MD-T054 |
| `lib/mock-draft/stat-words.ts` | Stat text and null words | MD-T054 |
| `use-row-focus-keeper.ts` | Focus after a row goes | MD-T054 |
| `draft/draft-view.tsx` | Draft view layout and slots | MD-T054 |
| `draft/spotlight-card.tsx` | Best available | MD-T054 |
| `draft/available-table.tsx` | List | MD-T054 |
| `draft/use-available-list.ts` | List, filters and search, shared with the tray | MD-T054 |
| `draft/list-filters.tsx` | Search and filters | MD-T054 |
| `draft/reason-line.tsx` | Reason and refusal text | MD-T054 |
| `draft/draft-confirm.tsx` | Confirm step | MD-T054 |
| `draft/order-control.tsx` | Order panel and its two slots | MD-T054 |
| `draft/queue-panel.tsx` | Queue | MD-T054 |
| `lobby/plan-select.tsx` | Computer mode control | MD-T103, MD-T115 |
| `plan-tag.tsx` | Computer mode tag, used in lobby, board, teams and results | MD-T103 |
| `player-card.tsx` | Player card | MD-T066 |
| `member-card.tsx` | Member card | MD-T068 |
| `member-name-button.tsx` | Name as a button | MD-T068 |
| `draft/plus-order-offer.tsx` | Beacon Plus offer | MD-T076 |
| `draft/board-picker.tsx` | Own and staff boards, rows given as props | MD-T081 |
| `draft/roster-panel.tsx` | Roster by spot | MD-T056 |
| `teams/teams-view.tsx` | All rosters | MD-T056 |
| `setup/setup-form.tsx` | Walkthrough and submit | MD-T050 |
| `setup/step-rail.tsx` | Five steps | MD-T050 |
| `setup/choice-tiles.tsx` | Radio tiles | MD-T050 |
| `setup/lineup-stepper.tsx` | Starting spots | MD-T050 |
| `setup/room-summary.tsx` | Your room panel | MD-T050 |
| `app/mock-draft/new/page.tsx` | Setup page | MD-T050 |
| `lobby/lobby.tsx` | Lobby screen | MD-T051 |
| `lobby/seat-row.tsx` | One team row | MD-T051 |
| `lobby/name-dialog.tsx` | Ask for a name | MD-T051 |
| `room/room-client.tsx` | Shell, state, and every view put together | MD-T052 |
| `room/use-room-channel.ts` | Live updates | MD-T052 |
| `room/connection-line.tsx` | Live updates are down | MD-T052 |
| `room/room-notices.tsx` | Loading, failed, closed, off | MD-T052 |
| `app/mock-draft/[code]/page.tsx` | Room page | MD-T052 |
| `room/room-header.tsx` | Header | MD-T053 |
| `room/clock-band.tsx` | Sticky clock | MD-T053 |
| `room/use-countdown.ts` | Time left | MD-T053 |
| `room/view-links.tsx` | View links | MD-T053 |
| `room/take-team-dialog.tsx` | Late arrivals | MD-T053 |
| `board/board-view.tsx` | View, layout switch and tray slot | MD-T055 |
| `board/board-table.tsx` | Table | MD-T055 |
| `board/board-cell.tsx` | One memoized cell | MD-T055 |
| `board/board-list.tsx` | One row per pick | MD-T055 |
| `owner/owner-controls.tsx` | Controls dialog | MD-T058 |
| `owner/fix-pick-dialog.tsx` | Change, remove, rewind | MD-T058 |
| `owner/acting-banner.tsx` | Picking for a team | MD-T058 |
| `room/autopick-notice.tsx` | The computer is picking for you | MD-T058 |
| `results/results-view.tsx` | Results page | MD-T059 |
| `results/grade-list.tsx` | Grades | MD-T059 |
| `results/lineup-chart.tsx` | Lineup ranking and table | MD-T059 |
| `app/mock-draft/[code]/results/page.tsx` | Results route | MD-T059 |
| `app/mock-draft/[code]/results/image/route.tsx` | Share image | MD-T059 |
| `room/room-tab-bar.tsx` | Phone bar | MD-T060 |
| `draft/phone-sheets.tsx` | Queue and lineup buttons and sheets | MD-T060 |
| `invite-notice.tsx` | Signed-out notice | MD-T061 |
| `app/tools/mock-draft/page.tsx` | Landing page | MD-T062 |
| `computer-explainer.tsx` | How the computer picks | MD-T062 |
| `board/draft-tray.tsx` | Tray | MD-T064 |
| `chat/chat-panel.tsx` | Messages and form | MD-T071 |
| `chat/log-panel.tsx` | Pick log | MD-T071 |
| `chat/chat-tabs.tsx` | Chat and Log tabs | MD-T071 |
| `chat/message-actions.tsx` | More panel on a message | MD-T073 |
| `chat/moderation-confirm.tsx` | Report, remove and mute confirms | MD-T073 |
| `app/admin/mock-draft/reports/` | Chat reports | MD-T073 |
| `app/admin/mock-draft/page.tsx` and its settings and words forms | Settings, words | MD-T046 |
| `app/my-beacon/rankings/[boardId]/mock-draft-offer-panel.tsx` | Offer a board | MD-T082 |

Already built: `app/admin/system/roles/` (MD-T013) and
`app/admin/system/accounts/member-roles.tsx` (MD-T014).

### 20.2 Existing files a task may change

| File | Change | Task |
| --- | --- | --- |
| `components/slide-up-dialog.tsx`, `components/confirm-dialog.tsx` | Top-layer check, overflow, `announcer` prop (0.7) | MD-T057 |
| `components/info-tooltip.tsx` | Second ref in `useTooltipDismiss` (section 9) | MD-T101 |
| `components/membership/get-plus-link.tsx` | `newTab` prop (6.5) | MD-T076 |
| `lib/page-width.ts` | `/mock-draft` in `WIDE_PREFIXES` (0.9) | MD-T050 |
| `components/app-shell/sidebar-state.tsx`, `components/mobile-tab-bar.tsx` | Tab bar swap (section 17) | MD-T060 |
| `app/my-beacon/rankings/[boardId]/page.tsx` | Draws the offer panel (18.5) | MD-T082 |
| `lib/site.ts`, `lib/nav-tree.ts`, `lib/tools-catalog.ts`, `lib/site-layout/default-settings.ts`, `lib/site-layout/parse.test.ts`, `app/tools/page.tsx`, `app/page.tsx`, `lib/breadcrumbs.ts`, `lib/bookmarks/icon.ts`, `lib/sitemap/sections.ts` | Tool entries (section 16) | MD-T062 |
| `app/leagues/[league_id]/draft/draft-room.tsx`, `app/tools/on-the-clock/page.tsx` | Ways in (section 16) | MD-T062 |

The Signal Scout leaderboard, the Long Shot row and the Long Shot podium belong
to MD-T016, MD-T017 and MD-T018, in that order (section 1).

## 21. Data the screens need that the types lack today

Checked against `lib/mock-draft/types.ts`.

1. A watcher's member key. `mock_draft_member_views.member_key` stores one, but
   neither the room types nor the `chat` event carries it, and the member card
   needs it for someone with no seat.
2. The count of projected weeks, which the player card shows beside the beat
   rate. `DrafterStats` has none; the player card route (MD-T065) returns it.
3. The player slug. `PlayerEntry` has none. The card route returns it for "Full
   profile", and the results page looks it up from the saved `playerId`, with
   the Sleeper id a photo needs, which `SavedPlayer` does not keep either.
4. Why a room is paused. Nothing says that a room paused itself because nobody
   was here, which the clock band shows (5.2).
5. The "Shift and R shortcut" setting (13.3). `mock_draft_member_views` has a
   column for each other setting and none for this one.

Closed since the first version of this file: `Seat.badge` is a `MemberBadge`,
`PickRecord.changed` marks a changed pick, `PoolSnapshot.adpAsOf` holds the ADP
date, `InjuryInfo.startedOn` holds the injury date, and `SavedPlayer` keeps the
name, position and team with each pick.

## 22. Choices made here where the plan was open

- One sticky clock at every width; the rail does not draw a second one.
- Flag shapes are a square, a diamond and an octagon. The pitch drew three
  squares, which differ too little without color.
- The tray is sticky in the flow and needs no bottom padding on the board.
- Picks are read in a batch when the computer is moving fast.
- Every room dialog has its own live regions, and only the newest one speaks.
- The room's phone bar takes the place of the site tab bar.
- "Pick for any team" (plan 12.6) covers the team on the clock.
- When the owner fills empty teams by hand there is no confirm step, so each
  pick is one press.
- "Mock draft" in the league tab is a button beside the view links, because it
  leaves the page.
- Copy shortened from the pitch under plan 12.18; the meanings did not change.
- The room link appears after the room is created, not in setup as the pitch
  drew it.

## 23. Build order

Run the steps in order. Tasks inside one step own different files and need
nothing from each other, so they can run at the same time. A task's data or
route task comes first: MD-T065 before MD-T066, MD-T067 before MD-T068, MD-T070
before MD-T071 and MD-T073, MD-T074 and MD-T075 before MD-T076, MD-T080 before
MD-T081, MD-T100 before the flags show real data, and MD-T102 (built) before
MD-T103.

1. MD-T015 member name; MD-T072 toast; MD-T057 announcer, dialog changes and
   settings; MD-T069 3RR tag and arrow; MD-T101 injury flag and card section;
   MD-T061 invite notice; MD-T046 admin settings; MD-T082 offer a board.
2. MD-T054 player parts, card host and the Draft view (needs T057, T101);
   MD-T103 plan control and tag (T057); MD-T053 header, clock and view links
   (T057, T069); MD-T058 owner controls (T057); MD-T073 message actions and
   reports page (T015, T057); MD-T016 Signal Scout board (T015).
3. MD-T066 player card (T054, T101); MD-T068 member card and name button (T015,
   T054); MD-T064 draft tray (T054); MD-T076 Beacon Plus offer; MD-T081 board
   picker (T015); MD-T017 Long Shot row.
4. MD-T056 roster panel and Teams view (T054, T068, T103); MD-T055 board (T054,
   T068, T069, T103); MD-T071 chat and log (T054, T068, T073); MD-T050 setup
   (T054, T057, T076, T081); MD-T083 staff board list data (T081); MD-T018 Long
   Shot podium.
5. MD-T051 lobby (T050, T068, T103); MD-T060 phone bar and sheets (T054, T056).
6. MD-T052 room shell. Runs alone. It imports every view, card and notice above
   and fills the slots, so no earlier task edits it.
7. MD-T059 results (T052, T055, T056); MD-T062 landing page, menus and ways in
   (T054).

MD-T077, the benefit copy on the selling pages, can run at any time after
MD-T074. The five shared builds keep the lead's order: T015, T072, T057, T054,
T056. The rest leave task number order only where a file they import has to
exist first.
