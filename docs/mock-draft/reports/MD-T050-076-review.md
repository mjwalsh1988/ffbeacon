# MD-T050 and MD-T076 review

Found by reading the code. Nothing was run in a browser or with a screen reader.
Paths are under components/mock-draft/ unless they start with another folder.

Checks run: npx tsc --noEmit -p . clean. npx eslint on the setup folder and the
two plus-order-offer files clean. npx vitest run on their tests: 6 files, 26
tests pass.

## High

H1. If the page's server action ends with redirect(), the reader is told the
room was not created when it was.
- setup/setup-form.tsx 262 to 270.
- In the installed Next 15, a server action that redirects REJECTS the promise
  the client awaits (server-action-reducer.js 264 to 270, "the action promise
  will be rejected with a redirect"). The bare catch turns that into
  { ok: false }.
- Failure: the room is saved, focus jumps to "The room was not created. Your
  choices are still here. Try again.", and the button is live again while the
  page is leaving. A second press makes a second room and uses up the limit.
  The build report says only that the action "then navigates", so a page
  builder is likely to use redirect().
- Fix, both parts:
  1. In the catch, let a redirect through before anything else:
     `catch (error) { unstable_rethrow(error); result = { ok: false }; }` with
     unstable_rethrow from next/navigation. submit() is called as
     `void submit(event)`, so the rethrown error does not reach
     RedirectBoundary. That is fine, because the router has already moved; the
     button stays busy, which is what is wanted.
  2. Preferred for the page, and worth writing on onSubmit's doc comment: the
     action returns the code, and the page's client wrapper calls router.push
     and returns { ok: true }. No redirect() in the action.
  Add a test where onSubmit rejects with a redirect error: no error block, and
  the button still reads "Creating".

## Medium

M1. A paying member can be sold Beacon Plus after a failed read.
- draft/plus-order-offer.tsx 18 and 37, setup/setup-form.tsx 74 and 715.
- readFeatureAccessForUser answers "yes", "no" or "unknown". The order route
  keeps "unknown" apart on purpose ("Do not sell a membership to someone who may
  already have one", lib/mock-draft/server/member-view.ts 214 to 220). The
  boolean boardAccess loses it, so "unknown" becomes the offer.
- Fix, with no component change: the page passes boardAccess false only when the
  answer is "no" and hasPermissionForUser(userId, "mock_draft.publish_board") is
  false. On "unknown" without the permission it passes boardAccess true, myBoards
  null, staffBoards null and boardsProblem "Your boards could not be read. Try
  again later." BoardPicker then shows only that line. Write the rule in the
  boardAccess doc comment. The room shell needs the same rule.

M2. The offer shows a buy link when Beacon Plus is not on sale, or when the
reader has already ordered it.
- draft/plus-order-offer.tsx 40 to 57.
- sales.enabled is a separate switch and defaults to off
  (lib/membership/default-settings.ts). The other limits check it:
  loadBoardOffer in lib/membership/board-limit.ts returns "buy", "membership"
  (paid but not started, card being retried, order pending) or null.
- Failure: from 2027-02-01 with sales off, "Get Beacon Plus" goes to a page that
  sells nothing. A member with a pending order is asked to buy again.
- Fix: add a prop `offer: "buy" | "membership" | null`, worked out on the server
  from loadAdReader() and loadAdWindow(new Date(), "mock-draft-boards"), the same
  way as loadBoardOffer. Draw GetPlusLink only for "buy". For "membership" draw
  the membership page link used in app/my-beacon/rankings/[boardId]/page.tsx 236.
  For null draw the sentence and "Not now" only.

M3. The three room message can state the wrong limit.
- setup/setup-form.tsx 96 and 275.
- The limit is an admin setting from 1 to 20 (lib/mock-draft/settings-rules.ts
  87). createRoom sends the right sentence with the real number, and the form
  replaces it with "You already have 3 open rooms."
- Fix: `message: result.message ?? NOT_CREATED`, delete TOO_MANY, and have the
  test pass the server's message with a limit of 5.

M4. A name the member never typed can be refused.
- setup/setup-form.tsx 165 and 254.
- When roomName is left out, the server uses a plain "Mock draft" for a member
  whose own name has a blocked word, and it does not need the blocked word list
  (lib/mock-draft/server/room-input.ts 44 to 61). The form always sends the
  default it filled in, so the server treats it as typed.
- Failure: that member presses Create without touching anything and hears "That
  name cannot be used. Try another." When the list cannot be read, every create
  fails with a plain "try again", even with an untouched name.
- Fix: keep a nameEdited flag, set in the field's onChange, and send
  `roomName: nameEdited ? values.roomName : undefined`. The page passes
  memberName already filtered as in room-input.ts 48 ("" when the name is
  blocked), so the name shown is the name saved.

M5. A list order that was not saved is lost with no word to the reader.
- setup/setup-form.tsx 41 to 49 and 265 to 270.
- The ordering is saved after the room exists. That save can be refused: board
  deleted, staff board withdrawn, membership ended, rate limit. The result type
  has only "made" and "not made", so the page can only drop the problem or say
  the room was not created, which is false.
- Fix: document on onSubmit that an ordering failure still returns { ok: true },
  and that the page carries it to the room (for example ?order=failed, which the
  lobby shows and speaks as "Your list order did not change. Try again.").

M6. A fixed lineup problem stays on the page as an error.
- setup/setup-form.tsx 233 to 236.
- The lineup message depends on rounds ("cannot have more spots than there are
  rounds", "Use fewer quarterback spots or add rounds"). set("rounds") clears
  only the rounds error.
- Failure: the reader does what the message says and adds rounds. The step still
  reads "has an error", and every lineup button still reads the old message.
- Fix: in set, after clear(field): `if (field === "rounds") clear("lineup");`.
  Add a test.

M7. The board note can be wrong after the format changes.
- setup/setup-form.tsx 726 to 735, draft/board-picker.tsx row.mismatch.
- The rows carry mismatch text worked out for one format. The reader changes
  Format from Superflex to 1QB and opens My rankings: a 1QB board still says
  "Built for Dynasty PPR 1QB", and a superflex board says nothing.
- Fix: until the form can work it out, the page passes only the scope part of
  the note ("Ranks only running backs"). Each row already shows its own format
  name. To keep the full note, add formatSlug to the row and let the form build
  "Built for {formatName}" when it differs from formatSlug.

## Low

L1. An error is read twice, or 16 times.
- setup/choice-tiles.tsx 54 and 78: the same message describes the fieldset and
  every radio. Entering the group can read it from both, and each arrow press
  reads it again.
- setup/lineup-stepper.tsx 45: all 16 buttons carry the lineup message, so each
  Tab reads the sentence again.
- Fix: in ChoiceTiles keep aria-invalid on the fieldset, drop aria-describedby
  there, and describe only the checked radio, or the first one when none is
  checked. For the lineup see L2. Update the two tests that expect the current
  form.

L2. The starting spots are not a named group.
- setup/setup-form.tsx 463.
- Fix: wrap the ul in `<div role="group" aria-label="Starting lineup"
  aria-describedby={lineupError ? ... : undefined}>`, move the id `-lineup` to
  the div, and remove errorId from LineupStepper.

L3. In forced colors every step looks current.
- setup/step-rail.tsx 27 to 29. A transparent border is drawn as a solid line
  there, so all five steps get the same 4 px line. aria-current is right.
- Fix: for the other steps use `pb-1 border-b-0` style spacing in place of
  `border-b-4 border-transparent`. Remove py-1 and set `pt-1` with `pb-2` for the
  other steps and `pt-1 pb-1 border-b-4 border-accent` for the current one.

L4. A count more than one over the limit cannot be lowered.
- setup/lineup-stepper.tsx 32 to 35. The limit is tested in both directions.
- Failure: a league prefill with 5 tight ends (limit 3). "Remove one" gives 4,
  which is over 3, so it says "3 is the most for this spot" and does nothing.
- Fix: `if (by < 0 && next < min)` and `if (by > 0 && next > max)`.

L5. A prefilled round count outside 10 to 30 shows a different number.
- setup/setup-form.tsx 167 and 440. With 8 the select has no such option and
  shows 10, while the summary and the submitted value say 8.
- Fix: use the prefill only when ROUND_OPTIONS includes it, else the default. Do
  the same for teams with TEAM_COUNT_OPTIONS.

L6. "Advanced order" does nothing, and says nothing, while Linear is chosen.
- setup/choice-tiles.tsx 90 to 93.
- Fix: when forced, add to the summary text: "Advanced order, open while Linear
  is chosen" (the chosen option's title), so a press that does nothing is
  explained.

L7. A lost connection says the room was not created when nobody knows.
- setup/setup-form.tsx 266. onSubmit can reject after the server saved the room.
- Fix: for a rejection use "We could not tell if the room was created. Check your
  rooms before you try again." with a link to /tools/mock-draft, which lists them.
  Keep NOT_CREATED for a refusal the server sent.

L8. The new tab link is set up in an effect.
- draft/plus-order-offer.tsx 28 to 35, 47 and 53 to 55. The server HTML has no
  target, so before hydration the link opens in the same tab and leaves the
  draft. The fact is only in the description, which some readers do not hear.
- The spec does ask for a new tab (6.5). Fix: with the prop below, delete the
  effect, linkRef and the visible "opens in a new tab" line, and render
  `<GetPlusLink newTab />`. The test should expect the name "Get Beacon Plus
  (opens in a new tab)" and no description.

## Offer copy

No phrase breaks the Writing quality rules. "Draft from your own rankings",
"Draft from staff rankings" and "Beacon Plus lets you use your boards, or a staff
member's, in any mock draft." match the spec and the order route. With
boardAccess worked out as in M1, nobody sees the offer before 2027-02-01, because
the feature is free to everyone until then. After that date the sentence stays
true. The link is the part that can be wrong (M2).

## The two edits to existing files

E1. lib/page-width.ts: right and safe. No page exists under /mock-draft today.
The prefix match is exact or followed by a slash, so /admin/mock-draft and
/tools/mock-draft keep their widths. Exact change, in WIDE_PREFIXES after
"/tools/on-the-clock":

```ts
  "/mock-draft",
```

E2. components/membership/get-plus-link.tsx: right and safe. The default is
false, so the five files that use it today (create-board-form, the board page,
ranker-app, wizard, board-usage-panel) render the same HTML. Exact change:

```tsx
/** The way to the Beacon Plus sales page from a limit. newTab keeps a live draft or a half filled form open. */
export function GetPlusLink({ className = "", newTab = false }: { className?: string; newTab?: boolean }) {
  return (
    <Link
      href={"/plus" as Route}
      className={`ss-btn ss-btn-violet min-h-11 ${className}`}
      {...(newTab ? { target: "_blank", rel: "noopener" } : {})}
    >
      Get Beacon Plus
      {newTab && <span className="sr-only"> (opens in a new tab)</span>}
    </Link>
  );
}
```

## Unverified

Layout at any width, both editions, forced colors, focus outlines and what a
screen reader says. H1 comes from reading the installed Next code, not from a
run.
