MD-T074 and MD-T080 build report

Files changed
- lib/membership/features.ts: new entry mock-draft-boards.
- lib/membership/types.ts: key added to FeatureKey.
- lib/membership/default-settings.ts: default and zod schema field.
- lib/membership/default-settings.test.ts: new defaults; two new tests (a stored row without the key gets the default and keeps its other switches; a stored off switch is kept).
- lib/membership/features.test.ts: three features.

Files created
- lib/ranking-boards/load-board.ts and load-board.test.ts.

No migration. The zod schema fills the missing key on read, and the admin form's repair path (storedAt in form-model.ts) fills it too.

Decisions where the plan was silent
- Default for mock-draft-boards is premium: true, following the owner rule in 12.19 that ranking boards in a mock are a Beacon Plus feature. It has no effect before the paywall start date (2027-02-01). Change one line in default-settings.ts if the switch should ship off.
- The registry summary field carries the benefit copy. Switch help: "When on, only members can use their own rankings or a staff member's as their player order in a mock draft, from the paywall start date."
- describeBoardMismatch(board, roomFormat) takes roomFormat as {slug, displayName}, compares slugs, joins two notes with ". ", and returns null when the board fits. A board with no format gets no format note. Scope "defense" reads "Ranks only defensive players".
- loadBoardWithPlayers returns null for a board that is not there. Neither loader checks access: on the admin client the caller must confirm the board is the reader's own or published. listBoardsForUser throws on a failed count and orders by updated_at (newest first), then id.

Checks
- npx tsc --noEmit -p .: clean.
- npx eslint on the seven files: clean.
- npx vitest run lib/membership lib/ranking-boards lib/legal app/admin/membership components/admin components/membership app/my-beacon/membership app/plus: 104 files, 1747 tests passed. The membership settings form test and Plus page data test needed no change.

Left for MD-T075: the feature state table for a free member, a member and staff, and the route refusal.

Benefits rendered from the registry (updated automatically)
- components/admin/membership-settings-form.tsx (the switch).
- app/admin/membership/settings/form-model.ts (flag fields, labels, save).
- app/admin/membership/settings/buyer-view.ts (line "Mock draft ranking boards today"). It does not render summary.
No customer-facing surface reads the registry, and nothing currently renders summary.

Hardcoded (needs MD-T077)
- lib/membership/copy.ts: the natural home for a mock-board sentence.
- lib/membership/plus-page.ts: model and FAQ (around lines 120-135 and 440-475).
- components/membership/plus-page-view.tsx: masthead description (line 32); line 80 "Game Plan is the first Beacon Plus feature" will be wrong once this is sold.
- app/plus/page.tsx: meta description.
- components/membership/plus-home-offer.tsx, plus-home-strip.tsx, home-game-plan-strip.tsx (fed by lib/membership/ad-state.ts).
- components/membership/plus-overview-block.tsx.
- components/membership/plus-cockpit-line.tsx.
- components/membership/member-status-panel.tsx (app/my-beacon/membership/page.tsx).
- components/membership/locked-game-plan.tsx (around line 174).
- lib/legal/membership-facts.ts and app/terms/page.tsx (Beacon Plus section, about lines 500-525).
- lib/llms/llms-txt.ts (line 148); check lib/llms/context.ts.
- Emails: no benefit list found by searching for "Game Plan" and "ranking board" in lib/email/order-emails.ts and the lib/membership mail modules; MD-T077 should confirm by reading lib/membership/notify.ts.

Unverified: nothing was run in a browser.

Waiting for the owner: nothing.
