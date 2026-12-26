# Build: "No paywall" copy, phase 2

Status: A1 to A6 and L1 to L5 from `plan-no-paywall-copy.md` are applied. Nothing committed. No SQL run. D1 to D7 were run by the orchestrator. DATABASE STEP: none.

## Changes

**A1. What the llms files say about the Game Plan** (`lib/llms/context.ts`)

- Old: "The Game Plan, a written plan for one team in a Sleeper league, belongs to Beacon Plus, a paid membership. The On The Clock draft helper, Manager Pulse and some league analysis pages need a free account."
- New: "The Game Plan is a written plan for one team in a Sleeper league. The On The Clock draft helper, Manager Pulse, the Free Agent Finder and some league analysis pages need a free account."
- Both files now add the output of the existing `loadMembershipCost()`, which follows the switches. Today it reads: "The Game Plan is free until February 1, 2027. From that date it is part of Beacon Plus, a paid membership." If the read fails, the sentence is left out (true only since the review fixes below).
- Files: `lib/llms/llms-txt.ts`, `lib/llms/llms-full-txt.ts`, `app/llms.txt/route.ts`, `app/llms-full.txt/route.ts`. The board limit sentence still appears when that switch is on, now as part of the same output.

**A2. Tools section of llms-full** (`lib/llms/llms-full-txt.ts`)

- Old: "Every tool listed here is free. The Game Plan, which is reached from inside a synced league, belongs to Beacon Plus. The On The Clock draft helper and Manager Pulse need a free account."
- New: "Every tool listed here is free to use. The Game Plan is a page inside a synced league and is not in this list. The On The Clock draft helper, Manager Pulse and the Free Agent Finder need a free account."

**A3. Home page Game Plan strip**

- The strip that says "Free with an account. Works for every Sleeper league." is shown only while the Game Plan is free. Its text is unchanged.
- Before, it also showed when the Game Plan was premium and Beacon Plus could not be offered (sales off, or the price could not be read). Now nothing shows there. A failed settings read also shows nothing.
- `loadHomeStrip()` in `lib/membership/ad-state.ts` decides between the offer, the free strip and nothing. The new `components/membership/home-game-plan-strip.tsx` draws the answer, and `app/page.tsx` uses both.
- This differs from the plan, which put the condition in the page. Moving it out is what made it testable.

**A4. FAAB page FAQ, on the page and in its structured data** (`app/tools/faab/written-sections.tsx`)

- Old: "Yes, and it stays that way. No account is needed. Signing in only saves your Sleeper username so the league loads by itself next time."
- New: "Yes. No account is needed. Signing in only saves your Sleeper username so the league loads by itself next time."

**A5. About, "What you can do here"** (`app/about/page.tsx`)

- Old: "Most of it is free, and most works with no account. Some league pages, live draft help and Manager Pulse need a free one."
- New: "Most of it is free, and most works with no account. Some league pages, live draft help, Manager Pulse and the Free Agent Finder need a free one."

**A6. Contact answer** (`app/contact/page.tsx`)

- Old: "A free account opens live draft help, Manager Pulse and the league analysis pages, and saves ..."
- New: "A free account opens live draft help, Manager Pulse, the Free Agent Finder and the league analysis pages, and saves ..."

**Labels**

| # | Place | Old | New |
|---|---|---|---|
| L1 | `app/page.tsx`, hero list | Free tools and rankings | Free tools, optional upgrades |
| L2 | `app/about/page.tsx`, panel heading | Mostly free, funded by one person | Free tools, optional upgrades |
| L3 | `app/api/og/page/[key]/route.tsx`, home tag | Mostly free | Free tools |
| L4 | same file, about tag | Mostly free | Free tools |
| L5 | same file, donate headline | Mostly free, | Free tools, |

L1 also changes the decorative icon from an open padlock to a wrench.

## Tests

- `app/llms.txt/route.test.ts`: both files carry only the Game Plan sentence for the current state (free, before, on), and none when the read fails.
- `lib/membership/ad-state.test.ts`: `loadHomeStrip` gives the offer, the free strip or nothing in each state, including failed reads.
- `components/membership/home-game-plan-strip.test.tsx` (new): the free strip shows when free, nothing shows when premium with no offer, and the offer replaces it.
- `components/membership/plus-free-claims.test.ts`: four phrases added, so "no paywall", "no premium tier", "no locked features" or "no locked tier", and "Yes, and it stays that way" cannot come back into app, components or lib.

Results:

- `npx tsc --noEmit -p .`: clean.
- `npx eslint --max-warnings 0` on the changed files and folders: clean.
- `npx vitest run` on lib/llms, both llms routes, app/api/og, components/membership, ad-state, lib/cockpit, app/tools/faab, app/about, app/contact and lib/og: 53 files, 654 tests, all pass.
- One comment in `app/page.tsx` was rewrapped after those runs.
- No share card test under `app/api/og/page` and no test that renders the home page exists. The full suite and the build were not run.

## Left

- Nothing was rendered. The hero label at 360 px and the donate share card headline need a look.
- Share cards are cached, so old pictures can show for a day or more.
- The sentence form "Every tool is free to use, and paid upgrades are optional." is live in the tools page help (row D3). No code sentence needed it, because the existing "Most of it is free" lines are true and were kept.

## Review fixes

Findings 3 to 6 of `review-no-paywall-copy.md`. Findings 1, 2 and 7 are database rows and belong to the orchestrator.

**3. A failed settings read no longer puts a cost sentence in the llms files**

- New `loadMembershipCostOrNull()` in `lib/membership/ad-state.ts` uses the strict settings loader and answers null when the read fails. Both llms routes use it.
- The files also leave the sentence out when the read fails and the server still holds an earlier good copy.
- About and Contact keep the lenient version, as the review says.

**4. About, Support panel** (`app/about/page.tsx`)

- Old: "One person builds it and pays for it. There is no company behind it."
- New: "One person builds FF Beacon and pays for it. There is no company behind it."

**5. Trade review page** (`app/tools/trade-calculator/review/page.tsx`)

- Old: "Check back shortly. Signal Check stays free." New: "Check back shortly. Signal Check is free to use."
- Old: "Signal Check stays free; the review is a person's read on top of it." New: "Signal Check is free to use; the review is a person's read on top of it."

**6. Funding text in llms-full** (`lib/llms/context.ts`)

- Old: "The Beacon Plus page at /plus gives the date the membership starts and what it costs."
- New: "The Beacon Plus page at /plus explains the paid membership."

Tests:

- `app/llms.txt/settings-read-failure.test.ts` (new) runs the real settings loader with a failing database and no earlier copy. Neither file has a cost sentence, and it returns once the read works.
- `lib/membership/ad-state.test.ts` has a case for the strict form. The mock in `app/llms.txt/route.test.ts` matches the new function.

Results:

- ESLint on the changed files: clean.
- Vitest on lib/llms, both llms routes, components/membership, ad-state and app/tools/trade-calculator: 34 files, 426 tests, all pass.
- Typecheck: two errors, both in `lib/faab/multi-league.test.ts` (lines 93 and 94), which another builder is editing. None in these files.
