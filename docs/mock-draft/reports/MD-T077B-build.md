MD-T077B build report

Done: the mock draft ranking boards benefit is now in every place the MD-T075-077 review listed. No SQL, no migration, app/terms and emails untouched.

Gate
- loadMockBoards and loadMockBoardCost (lib/membership/ad-state.ts) answer null when the mock draft switch is off or unreadable, when the settings cannot be read, or while the mock-draft-boards switch is off.
- The start date comes from programStart of the membership settings. No date is typed into code.
- No change to app/admin/mock-draft/actions.ts. Home, cockpit, My Beacon membership and Game Plan are built per request (per the earlier review), and /llms.txt is already revalidated by the save.

Sentences by place (DATE is the start date from the settings)
Reused word for word from /plus:
- A, before the date: "From DATE, using your own rankings or a staff member's in a mock draft is part of Beacon Plus too."
- B, from the date: "With Beacon Plus you can also use your own rankings, or a staff member's, in a mock draft."
- C, before the date: "Mock drafts are free with an account. Until DATE, everyone can use their own rankings, or a staff member's, in them. From that date you need Beacon Plus to do that."

- Home strip and offer: A or B after the ranking boards sentence.
- Home strip, from the date, the line that says what is free: "Your overall grade and mock drafts are free with an account." (new; shown while the mock draft switch is on, even if the boards switch is off). With it off: "Your overall grade is free with an account." as before.
- Cockpit line: C before the date, B from the date.
- Member status panel (My Beacon membership): A or B after the board limit sentence, in the offer only.
- Locked Game Plan: B (or A) after the board limit sentence in the "Open ... Game Plan" section.
- /llms.txt Beacon Plus link: adds " and lets you use your own rankings in mock drafts" (new, from the review's wording). With the board limit also sold it reads "... Game Plan for your Sleeper teams and raises the limit on ranking boards and lets you use your own rankings in mock drafts, with its plans, prices and common questions".

Files
- lib/membership/ad-state.ts, ad-state.test.ts
- lib/llms/llms-txt.ts
- app/llms.txt/route.ts, route.test.ts, settings-read-failure.test.ts
- app/my-beacon/membership/page.tsx, page.test.tsx
- app/leagues/[league_id]/game-plan/page.tsx, locked.test.tsx
- components/membership/plus-home-offer.tsx, plus-home-strip.tsx, plus-ads.test.tsx
- components/membership/plus-cockpit-line.tsx, plus-cockpit-line.test.tsx
- components/membership/member-status-panel.tsx, member-page-states.test.tsx
- components/membership/locked-game-plan.tsx, locked-game-plan.test.tsx

Decisions where the brief was silent
- The place that lists what stays free is the home strip's after-date line. No other place in scope has such a list.
- HomeAd's two new fields are optional, so existing callers need no change.

Checks
- npx tsc --noEmit -p . : clean.
- npx eslint on the touched files and folders: clean.
- npx vitest run lib/membership lib/llms components/membership app/plus app/llms.txt app/my-beacon/membership game-plan, sync-failure, home-read-failure, components/cockpit, guard and naming: 92 files, 1683 tests passed.

Not verified
- Nothing viewed in a browser or with a screen reader.

Waiting for the owner
- The terms sentences from the fix report, unchanged.

Waiting for the morning
- Nothing.
