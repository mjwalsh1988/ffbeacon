# MD-T066 and MD-T068 review

Paths are under components/mock-draft/ unless they start with another folder.
Checked by reading the code and running the three commands. Nothing was viewed
in a browser or with a screen reader.

Checks: npx tsc --noEmit -p . clean for the whole project. npx eslint on the
eight files clean. npx vitest run on the three test files: 16 passed.

## High

### H1. The confirm step can send a pick for the wrong team, late, or twice

player-card.tsx 116, 119 to 126, 315 to 326.

The card keeps only `asking`. DraftView keeps the pick number, turn kind and
latest pick, closes the step when they change, and checks again when the dialog
calls back. The card does neither.

- Wrong team: the owner opens "Give Lamar Jackson to Team 4?". Team 4 gets a
  pick another way and Team 5, also empty, is up. The turn is still "acting", so
  the dialog stays open and its title changes to Team 5 with nothing spoken. The
  owner presses "Choose" and Team 5 gets him. The same happens to a member with
  two picks in a row when the first one times out.
- Late: ConfirmDialog waits 180 ms before it calls onConfirm. If the turn ends or
  he is taken in that time, the timer still runs and the pick is sent.
- Twice: a double click or a second Enter inside those 180 ms starts two timers,
  so onDraft runs twice. The second answer is a refusal, spoken after a pick that
  worked.

Fix: follow draft/draft-view.tsx (Pending, `latest`, and the onConfirm checks).
Replace `asking` with `pending: { pickNo, turnKind, teamName } | null`. Close the
step when the pick number, turn kind or team name differs, and say "That pick did
not go through. Try again." In onConfirm read a `latest` ref. Return without
sending unless pending is still set, canDraft is true, pickNo, kind and team are
the same, `drafted` is null and draftingEntryId is null. Clear the pending value
in the ref before sending, so a second call finds nothing. Add a test for each of
the three cases.

### H2. A signed avatar URL gives the member's raw user id to the room

member-card.tsx 19 to 20 and 103, and the MD-T067 shape in the build report.

The stored path is `${user.id}/avatar-{time}.{ext}`
(app/my-beacon/profile/avatar-uploader.tsx 115). A Supabase signed URL carries
that path in the address and in its token, so `avatarUrl` puts the account id in
the page. Plan 12.12 asks for a signed URL and also says no raw user id. Both
cannot hold with this path.

Failure case: any watcher opens a member card and reads the user id in the image
address.

Fix: `avatarUrl` holds an address on our own site, for example
`/api/mock-draft/{code}/member/{seatOrKey}/avatar`. That route makes the same
room checks, reads the file on the server and returns the bytes with a private
cache header. Change the comment on the field to say it never holds a storage
address. Add an MD-T067 test that the account id appears nowhere in the JSON.
The lead should know the plan's "signed avatar URL" wording has to change.

## Medium

### M1. A pick that fails with an error is silent

player-card.tsx 141 to 146. DraftView documents that a rejection counts as
false, catches it and speaks. Here `void send()` has no catch.

Failure case: the connection drops as the member presses Draft. The button goes
back to "Draft", nothing is said, and the clock keeps running.

Fix: catch it, treat it as false, set a local refusal "That pick did not go
through. Try again.", draw it with ReasonLine `refusal`, and speak it politely.
Clear it on the next press and when pickNo changes. Test with a rejected onDraft.

### M2. A pick that resolves late can close a different card

player-card.tsx 141 to 146 with card-host.tsx `close`. The host's close shuts
whatever card is open.

Failure case: the member presses Draft, closes the card while it is sending, and
opens another player. The first pick resolves and shuts the second card.

Fix: keep a mounted ref (set true in the effect, false in its cleanup, so strict
mode works). After the await, return without onDrafted or onClose if the card has
gone.

### M3. "Your time ran out" is said when it may not be true

player-card.tsx 119 to 126. Every end of turn except a pause gets this line.

Failure cases: the owner picks for the member; the owner opens the member's team
and they become a watcher; the draft finishes; the owner is acting for a team and
that turn ends. When the timer really ran out, the room already says "Time ran
out. {Name} was drafted for you.", so the reader hears it twice.

Fix: as in DraftView, say nothing for "watching" and "finished" or when a pick was
made for the reader (needs a prop, for example `pickedForMe`). Otherwise say
turnText(turn).

### M4. He is taken while the card is open and the card does not say so

player-card.tsx 130 to 139. The confirm step vanishes, or focus jumps from Draft
to the h2, and only his name is read. With "Read picks aloud" off nothing
explains it.

Fix: when `drafted` becomes set and the confirm step was open, say "{Name} was
just taken. Pick someone else." When focus was moved and no pick line was spoken
(pass in the `pickWasRead` function DraftView already has), say "{Name} was just
drafted." Say nothing for the reader's own pick.

### M5. A first load failure is never announced

md-t066-068-card-load.tsx 33 to 35. `retried` must be true before a failure is
spoken. The reader is on the Close button when "Loading his numbers" turns into an
error with a new button, and hears nothing. That is a status message under WCAG
4.1.3. Spec 10.1 is silent only about a load that works.

Fix: speak failedText each time the status becomes "failed", first time included.
On a "Try again" press speak loadingText once, since the button otherwise gives no
answer until the load ends. Update the header comment and the test.

### M6. No way to undo a mute

member-card.tsx 79, 147 and 152 to 163. Spec 11.3: "Undo on the member card:
'Unmute'." The card removes the button and shows "Muted in this room." for good.

Failure case: the owner mutes the wrong person and cannot reverse it.

Fix: add `onUnmute?: () => void`. When muted and it is given, keep the same button
in place with the text "Unmute in this room", so focus stays on it and the focus
handover is not needed. The shell says "{Name} is muted in this room." or "{Name}
can send messages again." once. Show "Muted in this room." only when onMute or
onUnmute was given, so other members are not told.

### M7. The exact account creation time is sent for a month and year

member-card.tsx 21 to 22 and 42 to 53. Plan 12.12 allows "month and year". An ISO
time gives every person in the room the exact second the account was made.

Fix: `memberSince` becomes the finished words "March 2026", or null, made on the
server in Eastern time. Remove MONTH_YEAR and memberSinceText from the card. Add
formatEasternMonthYear to lib/datetime.ts for the route (the lead or MD-T067 owns
that edit). This also ends the card's own Intl.DateTimeFormat, which goes around
lib/datetime.ts.

### M8. The flag and the Injuries section can disagree

player-card.tsx 111 and 235. The header reads entry.injury first. The section
reads only data.injury.

Failure case: the pool has a High risk flag and the route's injury read failed.
The header says "High risk" and the section says "Not available".

Fix: the pool entry already holds the whole InjuryInfo, history included. Take
`injury` out of PlayerCardData and give both places one value. A missing
entry.injury means none was reported, so pass the section a clean InjuryInfo in
that case and keep null for not loaded. If the lead wants a fresher read from the
route, use `data?.injury ?? entry.injury ?? null` in both places.

### M9. Source name and format are fixed in the code or missing

player-card.tsx 238 to 257. "FF Beacon value" is typed in, while OrderControl
takes `sourceName` for the same source. The card never says which format the value,
the rank and the points are for.

Fix: add `sourceName` and `formatName` props (display names from the room). Label
`${sourceName} value`. Under the h3 add `text-sm text-ink-muted`: "For
{Superflex}." Under Past seasons: "Points use {Superflex} scoring."

## Low

- L1. player-card.tsx 280. In the card, "Draft anyone on this list." and "Choose
  anyone on this list." point at a list that is not there. Fix: in the card use
  "Your turn. You can draft him now." and "Picking for {Team 4}. You can choose
  him now." Keep turnText for the other states.
- L2. player-card.tsx 159. scroll-mb-24 is 96 px. The sticky row is about 118 px
  when its reason wraps at 360 px, and more with a refusal, so a focused control
  above it can be covered. Fix: scroll-mb-48 on both.
- L3. player-card.tsx 347. "PPG" is not explained in this card (plan 12.18). Fix:
  add "PPG is points per game." under the table and point the table at it with
  aria-describedby.
- L4. player-card.tsx 352. Seasons are drawn in the order the route sends, while
  InjurySection sorts oldest first. Fix: sort a copy the same way.
- L5. player-card.tsx 202 to 213. With projectedWeeks null, "in those weeks"
  refers to nothing. Fix: then say "How often he met or beat his projected
  points."
- L6. md-t066-068-card-load.tsx 57 to 59. Any blur clears `focused`, including a
  switch to another window. If the load ends meanwhile, the button goes and focus
  falls to the page body. Fix: clear it only when event.relatedTarget is set, as
  the player card's action row does.
- L7. member-name-button.tsx 36. Only the height is 44 px. A name like "Jo" is
  under 44 px wide. Fix: add min-w-11. PlayerNameButton in player-parts.tsx has
  the same gap and belongs to its own owner.
- L8. member-card.tsx 146. pickCount is fixed when the card loads and goes out of
  date while the draft runs behind it. Fix: take it from the shell, which holds
  the picks, and drop it from the route.
- L9. member-card.tsx 34 to 35. Not muting yourself rests on the caller leaving
  onMute out. Fix: the mute route (MD-T070) must refuse the caller's own seat or
  key, and the shell must not pass onMute for the reader.
- L10. Tests. Nothing covers Escape with the confirm step open (only the top
  dialog closes), the turn ending during the confirm step, or him being drafted
  during it. Add these with H1, M3 and M4.

## Route shapes

MD-T065, player card route. Accept with changes:

- slug: accept.
- seasonNumber: accept.
- projectedWeeks: accept. Read it from the projection source named in the pool
  snapshot, with the same cutoff as the pool's beat rate, so "62%" and "of 41
  projected weeks" describe the same weeks.
- pastSeasons: accept. At most three rows, room format scoring, null points in a
  played game counted as zero.
- injury: remove (M8).

MD-T067, member card route. Accept with changes:

- name, badge, bio, seat: accept. The name must be the public display name with a
  neutral fallback, never a first or last name.
- avatarUrl: change to an address on our own site (H2).
- memberSince: change to month and year words (M7).
- pickCount: remove (L8).
- No email, user id, queue or board is in the shape. Keep the allow-list test.

The member card has no report control. Reports are per message (spec 11.3,
MD-T073), so none is missing here.
