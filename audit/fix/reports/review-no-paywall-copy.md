# Review: "No paywall" copy

Verdict: safe to commit once findings 1 to 3 are fixed. Findings 1 and 2 are database rows only. No code change was found that is false in today's state.

Counts: 0 high, 3 medium, 4 low.

## Findings

### 1. Medium. The answer to "Is FF Beacon really free?" does not read clearly

`guide_entries` 8380ec93-7d55-43f1-9270-9b8864824493 (home) and e5eeb82c-fc52-45c4-8ef9-c23dc3a2240d (about).

- "The tools are, and so are the rankings ..." has no "free" in it. The meaning depends on the question. A screen reader user who moves by line or paragraph into the answer hears an unfinished sentence.
- "reviews of a team or a trade written by a person" can be heard as a trade written by a person.
- Both rows send the reader to "the Beacon Plus page". The panel prints plain text, so there is no link, and /plus is not in the menu or footer. While sales are off, the home page and league ads that link to it are gone too. Give the address.

```sql
update public.guide_entries set updated_at = now(), body =
'Most of it is. The tools, the rankings, the games, the guides and the help in our Discord are free. We charge for two things, and both are optional: Beacon Plus, which is a paid membership, and a team or trade review that a person writes for you. The page at ffbeacon.com/plus says what a membership includes and whether it is on sale.'
where id = '8380ec93-7d55-43f1-9270-9b8864824493' and md5(body) = '39955b00d5edc1c131ff367a65e8a2e3';

update public.guide_entries set updated_at = now(), body =
'Most of it is. The tools, the rankings, the games, the guides and the help in our Discord are free. Paid upgrades are optional, and ffbeacon.com/plus explains the membership.'
where id = 'e5eeb82c-fc52-45c4-8ef9-c23dc3a2240d' and md5(body) = 'e87a9584d3ea114da387df27e8c5de79';
```

### 2. Medium. A second row on the games page contradicts the rewritten one

`guide_entries` 62a8dae6-1009-49ce-b2c9-3da9c651b1bd, "What is the Games hub?". It says "Signal Scout is playable now, and Would You Rather is on the way." The rewritten row in the same panel says Would You Rather can be started now and names Long Shot. All three games are live in `lib/games-catalog.ts`. This row is older than the change and was not in the plan.

```sql
update public.guide_entries set updated_at = now(), body =
'It is where our free fantasy football games are: Signal Scout, Would You Rather and Long Shot. Every game is built on the same real player data that powers our rankings and tools, and each one is designed to play the same by eye or by ear.'
where id = '62a8dae6-1009-49ce-b2c9-3da9c651b1bd' and md5(body) = '6e3feab576e11ac375f4971fae905342';
```

### 3. Medium. A failed settings read can put a false cost sentence in both llms files for an hour

`lib/membership/ad-state.ts:53` (`loadMembershipCost`), `app/llms.txt/route.ts:36`, `app/llms-full.txt/route.ts:29`.

- `loadMembershipSettings` never throws on a failed read. It returns the last good copy, or, on a server that has read nothing yet, defaults with the start date moved to today (`settings.ts:62`).
- In that second case the sentence is "The Game Plan is part of Beacon Plus, a paid membership." Before February 1, 2027 that is false, and both files are cached for an hour.
- So `.catch(() => null)` does not do what the build report says ("If the read fails, the sentence is left out"), and the route test for it throws from a mock, which the real function does not do on a failed read.

Fix: read strictly for these two files. In `ad-state.ts`:

```ts
/** What the premium features cost today, in sentences that follow the settings. */
export async function loadMembershipCost(now: Date = new Date(), load = loadMembershipSettings): Promise<string> {
  const settings = await load(createAdminClient());
```

Import `loadMembershipSettingsStrict` beside it and add:

```ts
/** The same, or null when the settings cannot be read. For files that are cached for an hour. */
export const loadMembershipCostOrNull = (): Promise<string | null> =>
  loadMembershipCost(new Date(), loadMembershipSettingsStrict).catch(() => null);
```

Use `loadMembershipCostOrNull()` in both routes, update the route test mock to match, and add a case in `ad-state.test.ts` where the strict read rejects and the answer is null. That test file mocks the settings module, so its mock needs the strict loader. About and Contact call the lenient version and can stay as they are: they are not in this change, and the lock is also closed on that server at that moment.

### 4. Low. "it" on the About panel has lost its noun

`app/about/page.tsx:440`. Under the new title "Free tools, optional upgrades", the helper "One person builds it and pays for it." refers to nothing. Replace with: "One person builds FF Beacon and pays for it. There is no company behind it."

### 5. Low. Two "stays free" promises remain

`app/tools/trade-calculator/review/page.tsx:81` and `:126`. "Signal Check stays free" is the same kind of permanent promise that was removed from the FAAB page.

- Line 81: "Check back shortly. Signal Check is free to use."
- Line 126: change "Signal Check stays free; the review is" to "Signal Check is free to use; the review is".

The question "What stays free?" on the Beacon Plus page is a fair question about the plan and can stay.

### 6. Low. The llms files describe /plus too firmly

`lib/llms/context.ts:38`. "The Beacon Plus page at /plus gives the date the membership starts and what it costs." The start date is only on the page while it is ahead, and prices are shown only when a plan and a payment method are available. Older than this change. Replace with: "The Beacon Plus page at /plus explains the paid membership."

### 7. Low. Stock phrase in a rewritten row

`guide_entries` da16a6a0-a313-4c6f-a46b-4f9c9da4bc12 still opens with "It is the heart of the whole project." Older than this change.

```sql
update public.guide_entries set updated_at = now(), body =
replace(body, 'It is the heart of the whole project. Our Discord is a free community', 'It is a free community')
where id = 'da16a6a0-a313-4c6f-a46b-4f9c9da4bc12' and md5(body) = 'bceebb9c473169380abc6dcd0f181366';
```

## 1. Truth in every state

"Every tool is free to use, and paid upgrades are optional" holds in every state.

- Game Plan: it is not in `TOOL_CATALOG`, the tools menu, the tool pages or `lib/site.ts`. No visitor copy found calls it a tool. The free home strip has the eyebrow "New in League Pulse", which is a tool, but that strip now disappears once the Game Plan is premium.
- Paid checks in app, components and lib lead only to the Game Plan (its page, marks, ads and saved choices) and ranking boards.
- Ranking board limit in force: a free account can still open Beacon Ranker, build and save, with 2 boards. A guest can use it too. The tool is limited, not closed, and "paid upgrades are optional" tells the reader that more can be bought. No qualifier is needed. The Beacon Ranker FAQ, the Beacon Plus page and both llms files state the numbers when the switch is on.
- If the owner wants the limit stated beside the claim, use this, and only while that switch is on: "Every tool is free to use. A free account can have 2 ranking boards, and Beacon Plus raises that to 25." It should not go in a database row, because rows do not follow the switch.

| State | Home strip | llms cost sentence |
|---|---|---|
| Game Plan switch off | Free strip, true | "free with an account", true |
| On, before the date, sales on | Offer, "Free until" the date, true | "free until", true |
| On, before the date, sales off | Free strip, true | "free until", true |
| On, after the date, sales on | Offer with price, true | "part of Beacon Plus", true |
| On, after the date, sales off or price unreadable | Nothing | "part of Beacon Plus", true |
| Settings read failed, last good copy held | Follows that copy | Follows that copy |
| Settings read failed, no copy held | Nothing | Can be false, finding 3 |

The board switch adds a board sentence to the offer and the llms files only when it is on. The remaining changed sentences (labels, account lists on About and Contact, FAAB answer) do not depend on a switch.

## 2. Home strip

- Correct in each state in the table. It is server rendered, so no false text shows first and is then replaced.
- Reads: `loadHomeStrip` reads settings a second time when there is no offer, from a one minute in-process memo, so there is no extra database read in normal use. When the read fails nothing is memoized, so a failure costs one more attempt. Acceptable.
- It runs beside the content read, as before, and is skipped when the strip is switched off in site layout.
- Both strips use an h2 named through aria-labelledby, and the links have clear text. When nothing shows, no empty section or heading is left.

## 3. Completeness

- No "paywall", "premium tier", "completely free", "always free", "no subscription" or "100% free" claim is left in visitor copy in app, components or lib. No "Mostly free" label is left.
- "Most of it is free" lines are true and can stay.
- Database: guide rows, guide pages, products, site layout, membership settings, prompts in `beacon_settings`, source descriptions, published articles and relay text were searched. `commerce_settings` and `long_shot_settings` have no row, so code defaults apply. Only the rows in findings 1, 2 and 7 need work.

The seven rewritten rows, checked against the code:

- On The Clock, Manager Pulse, the Free Agent Finder and Long Shot each show a signed-out reader a sign-in card or notice in place of the live tool or game. True.
- Signal Scout and Would You Rather have guest play on, with 2 rounds a day and 2 votes. "You can start" is accurate.
- The account, tools and games rows (c6f20e06, bb6a569a, b0cd9c3c, 1c5e99c6) are true and read well.

## 4. Copy rules

The changed files are plain ASCII with LF line endings. Apart from findings 1, 4 and 7, no rule is broken.

## 5. Accessibility and share images

- Hero list: the wrench is aria-hidden and the label is real text in a list item. No accessible name changed.
- Share image alt text is the page title plus "on FF Beacon" (`lib/page-og.ts:67`). It never carried the tags, so nothing is out of step.

## 6. Tests

- 6 files, 78 tests pass: llms route, lib/llms, ad-state, home strip and free claims. ESLint is clean on the changed files.
- The new tests check output for each state. No existing assertion was removed or loosened. The one gap is the failed read case in finding 3.

## Not checked

- Nothing was rendered: the hero label at 360 px and the donate card headline still need a look.
- The full test suite, typecheck and build were not run, as instructed.
- Database search was by phrase, so a claim in other words could have been missed. Discord messages already posted were not searched.
