MD-T077B fix report

All six findings are resolved with the reviewer's fixes and wording. No SQL, no migration.

Fixes
- M1: buildLlmsTxt takes boards and mockBoards ({ from } or null) and builds the Beacon Plus entry in plusDescription. Both are dropped when membershipCost is null (failed strict read), and mockBoards also needs mockDraftOn.
- L1, L2: home strip rewritten as given.
- L3: loadMockBoards comment corrected. The test now runs the real settings loader against a failing database and gets { from: null }.
- L4: loadHomeAd test with the clock before and after the date.
- L5: mockBoardsSentence moved to lib/membership/copy.ts. The five components import it from there. Text unchanged.

Decision where the review was silent
- With only board limits sold before the date, mockBoards is null, so the builder also needs the boards' date. The route reads loadAdWindow(now, "ranking-boards") and passes boards only when loadBoardCost also has a sentence (equal limits are no benefit). buildLlmsTxt no longer takes boardCost.

Final sentences (DATE is the start date from the settings)

/llms.txt Beacon Plus entry. Always first:
- "The paid membership that opens the Game Plan for your Sleeper teams."
Then one of these, or none:
- From DATE, both: "Members also get more ranking boards and can use their own rankings in mock drafts."
- From DATE, mock boards only: "Members can also use their own rankings in mock drafts."
- From DATE, board limits only: "Members also get more ranking boards."
- Before DATE, both: "From DATE it also raises the limit on ranking boards, and you need it to use your own rankings in mock drafts."
- Before DATE, mock boards only: "From DATE you also need it to use your own rankings in mock drafts."
- Before DATE, board limits only: "From DATE it also raises the limit on ranking boards."
Always last:
- "The page has the plans, prices and common questions"

Home strip and offer, mock boards sold:
- From DATE, end of the paragraph: "With Beacon Plus you can also use your own rankings, or a staff member's, in a mock draft. A mock draft is a practice draft that does not count."
- Before DATE, last line (nothing added to the paragraph): "Game Plan becomes part of Beacon Plus on DATE. From that date you also need Beacon Plus to use your own rankings, or a staff member's, in a mock draft. A mock draft is a practice draft that does not count."

Unchanged, now in copy.ts (/plus, cockpit, My Beacon membership, locked Game Plan):
- "From DATE, using your own rankings or a staff member's in a mock draft is part of Beacon Plus too."
- "With Beacon Plus you can also use your own rankings, or a staff member's, in a mock draft."

Files
- lib/llms/llms-txt.ts
- app/llms.txt/route.ts, route.test.ts, settings-read-failure.test.ts
- lib/membership/ad-state.ts, ad-state.test.ts, copy.ts, copy.test.ts (new), plus-page.ts
- components/membership/plus-home-strip.tsx, plus-ads.test.tsx, plus-cockpit-line.tsx, member-status-panel.tsx, locked-game-plan.tsx, plus-page-view.tsx

Checks
- Before the fixes: 10 new or changed tests failed (M1, L1, L2, L5).
- L3 and L4 are a wrong comment and missing coverage, not wrong behavior, so their tests also pass on the old code.
- npx tsc --noEmit -p . : clean.
- npx eslint lib/membership lib/llms app/llms.txt components/membership: clean.
- npx vitest run lib/membership lib/llms components/membership app/plus app/llms.txt app/my-beacon/membership game-plan home-read-failure components/cockpit guard.test naming.test: 99 files, 1821 tests passed.

Not verified
- Nothing viewed in a browser or with a screen reader.

Open (outside the six findings)
- With mock drafts on but their boards not sold, the home strip's "Your overall grade and mock drafts are free with an account." names mock drafts with no explanation. The reviewer's L2 fix covers only the sold case, so it is unchanged.
