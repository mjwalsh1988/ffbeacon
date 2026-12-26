# Second review: ranking board limit, fix pass

Reviewed 2026-12-25, uncommitted tree on main. Only the fix pass was reviewed. No source file was edited, and the database test was not repeated.

## Verdict

Safe to commit once findings 1 and 2 are fixed. Findings 3 to 6 are low and small enough for the same pass.

Counts: blocker 0, high 0, medium 2, low 4.

## Findings

### 1. Medium. Before the start date, the /plus FAQ and the terms still say an account with more than 2 boards can only read and delete them

Where: `boardsKeptSentence`, `lib/membership/copy.ts:43-44`. Used at `lib/membership/plus-page.ts:466` (FAQ and its structured data) and `lib/legal/membership-facts.ts:50` (terms section 9).

Scenario: the owner turns the switch on in January. The FAQ says an account can have up to 25 boards until February 1, 2027, then says "An account with more than 2 can read and delete them, and can edit them again once it is down to 2." That is stated as true now, and it is false until February 1. After the date it is also too broad, because a member's account with 10 boards is "an account with more than 2" and can edit them all. The first review passed this answer; it should not have.

Fix:

```ts
export const boardsKeptSentence = (freeLimit: number, from: string | null = null): string =>
  `If a membership ends, no board is deleted. ${from ? `From ${from}, a` : "A"} free account with more than ${freeLimit} can read and delete them, and can edit them again once it is down to ${freeLimit}.`;
```

- plus-page.ts:466: pass `boards.from`.
- membership-facts.ts: pass `startDate` when the feature state is "before", else null.
- The email needs no new argument, because it is sent only with the limit in force.
- Update the expected text in `membership-facts.test.ts` and `membership-emails.test.ts`. Extend the before-state test in `plus-page-view.test.tsx` to assert that the answer has "From February 1, 2027, a free account with more than 2".

### 2. Medium. A lost connection while pressing the community switch is not handled

Where: `app/my-beacon/rankings/[boardId]/community-panel.tsx:45-57`.

Not new, but this is now the only control on a locked board, and it is a privacy choice. `saveBoardMeta` is awaited inside `startTransition` with no `try`. If the request itself fails (offline, timeout, a deploy in between), React 19 throws the error to the nearest error boundary. The board page is replaced by the error page, and the panel's status line never says that the choice was not saved. The board editor catches the same call (`board-editor.tsx:222-225`).

A refusal the server returns is handled: the switch goes back and the message is in a `role="status"` line. One gap there: the same message twice in a row does not change the text, so the second failure is silent.

Fix:

```ts
  const toggle = () => {
    if (pending) return;
    const next = !optOut;
    setOptOut(next);
    setStatus("");
    startTransition(async () => {
      let error: string | null = null;
      try {
        const r = await saveBoardMeta(boardId, { communityOptOut: next });
        if (!r.ok) error = r.error;
      } catch {
        error = "We could not confirm that change. Reload this page to see the current setting.";
      }
      if (error) setOptOut(!next);
      setStatus(
        error ??
          (next
            ? "This board is left out of the community rankings."
            : "This board is included in the community rankings."),
      );
    });
  };
```

Give `saveFormat` the same `try` and `catch`. Add a test that mounts the panel and presses the switch for: saved, refused, and thrown. No test presses this switch today.

### 3. Low. The community switch is 42 px tall to the touch, and loses focus when pressed

Where: `community-panel.tsx:86-97`. Both were there before.

- Size: the button is 28 px high with a 1 px border. The `before` area is placed from inside the border, so it is 26 + 8 + 8 = 42 px high. The rule is 44. Fix: `before:-inset-y-2.5`, which gives 46.
- Focus: `disabled={pending}` disables the button that has focus, so a browser can drop focus to the page while it saves. Fix: replace it with `aria-disabled={pending}`. The `if (pending) return` in finding 2 stops a second press.

The rest is right: a real label ("Include in community rankings"), `role="switch"` with `aria-checked`, and the site's focus outline.

### 4. Low. The real "last settings" function has no test

Where: `lib/membership/settings.ts:32`. `board-limit.test.ts` replaces the whole settings module, so it proves what the board limit does with a last copy, not that the copy is safe. If someone later stores the closed defaults in `lastGood`, every board test still passes.

Fix: in `settings.test.ts`, after the first failed `loadMembershipSettings` call, assert `lastGoodMembershipSettings()` is null. After the good read and the next failure, assert it equals the defaults that were read.

### 5. Low. The admin error for the member limit can state the wrong rule

Where: `app/admin/membership/settings/form-model.ts:112`. With the switch on, a free limit of 5 and a member limit of 4, the error says "no lower than the free limit". The owner enters 5 and is refused again with a different message.

Fix: "Enter a whole number from 1 to 100. It cannot be lower than the free limit, and must be higher while the ranking board switch is on."

### 6. Low. The new "You can edit the boards you have" is not read out after a delete

Where: `components/membership/board-usage-panel.tsx:48-66`. Going from 3 boards to 2, the count is announced, but the new sentence is outside the status line. The sentence is on the page and easy to reach, so this is optional. Fix: at exactly the limit on My Rankings, put the sentence inside the `role="status"` paragraph as part of the same string, and remove it from the paragraph below. The count test in `page.test.tsx` at 1 of 2 is not affected.

## Each applied finding

| First review | Result |
|---|---|
| 1, server | Correct. See below |
| 1, page | Correct. The panel shows when locked and when the limit is unread, without the format control. Findings 2 and 3 are about the switch itself |
| 2, before the date | The two named sentences are fixed. Finding 1 is a third one |
| 3, bar | Correct. No role, no value attributes, `aria-hidden`. The count is one text node |
| 4, signed-in home line | Correct in every state |
| 5, Cancel focus | Correct, with a test that presses it |
| 6, unlock sentence | Correct, and only on My Rankings. Finding 6 is optional |
| 7, "above" text | Correct |
| 8, last settings | Correct. Finding 4 is a missing test |
| 10, guest claim | Correct. A failed second read keeps the refusal and the cookie |
| 11, membership link | Correct |
| 12, equal limits | Correct. Finding 5 is wording |
| 13, admin intro | Correct |
| 14, plan document | Correct |
| 16, ended email | Correct, apart from the wording in finding 1 |

### The community switch on the server

`saveBoardMeta` (`actions.ts:229-312`) runs sign-in, then suspension, then ownership, then builds `update`, then decides from `update`. By reading:

| Patch sent on a locked board | Result |
|---|---|
| `{ communityOptOut: true }` or `false` | Saved. Writes `community_opt_out` and `updated_at` only |
| the same with `name: undefined` | Saved. The undefined key never reaches `update` |
| the same with an unknown key, such as `user_id` or `community_opt_out` | Saved. The unknown key is dropped and never written |
| the same with `updated_at` | Saved. The sent value is dropped; the server sets its own, after the decision |
| the same with `name`, `tiersEnabled`, `tierLabels` (even empty) or `formatSlug` | Refused, nothing written |
| `{ communityOptOut: undefined }` | Nothing to do, nothing written |
| a value that is not true or false | Turned into true or false, as before |

The limit is not read at all for the one-field patch, so it works when the limit cannot be read. I found no way through.

### The last settings copy

- `lastGood` is set in one place, the strict loader, after a successful read. `closedDefaults()` is only returned, never stored.
- A missing row stores the code defaults. That is a successful read and the documented meaning of a missing row, and it was already so.
- A row that fails validation throws before `lastGood` is touched.
- It cannot stay old for long in a way that matters: a failure is not remembered, so every request tries the real row again, and the first good read replaces the copy. While reads fail, a server keeps its last switch and limits. A server with no copy refuses.
- A failed membership check is separate and still gives "unknown", not free.
- The Game Plan's settings behavior is unchanged. The change to `settings.ts` only adds a reader.

### /plus states

| State | Result |
|---|---|
| Switch off | Silent |
| Before the date | Notice, section and "What stays free?" are true. Finding 1 for the last FAQ answer |
| On | True. Finding 1 for "an account with more than 2" |
| Sales off, switch on | The limits are stated and the page says it is not on sale. No offer beside the limit |
| Equal limits | Silent everywhere, including home, terms, the email and the membership page |

### Copy rules

Every new or changed visitor-facing sentence was read. Plain ASCII, American English, no listed phrases, no contrast frames. Only finding 1 needs a change, and that is for truth.

### Tests

- No `guard.test.ts` or `naming.test.ts` has a change in the tree.
- No test was weakened. Assertions on the old limit of 50 were replaced with ones on the new limits. The 0416 check now has a literal 50, because the constant is gone and 0419 replaces that cap.
- The new tests assert behavior: what is written, what is refused, where focus goes, what the page says. The locked page test for "Save format" is a real check, because the test board has no format and would show that control in the editor.

## Checks run

- `npx vitest run` on the rankings, ranker, membership, email, legal and ranking-boards folders: 94 files, 1,621 tests, all pass.
- `npx eslint --max-warnings 0` on the touched folders except lib/legal and lib/llms: clean.
- `npx tsc --noEmit -p .`: six errors, all in `lib/beacon-brief/match-players.test.ts`, which another agent is editing. None in this feature. Run it again once that work is finished, before the commit.
- Not run: the full suite and the build. Nothing was checked in a browser or with a screen reader.
