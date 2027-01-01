MD-T075 and MD-T077 build report

MD-T075: server rule
The rule in lib/mock-draft/server/board-access.ts was already complete and was not changed. Its only callers are setOrder (member-view.ts) and the board picker (board-choices.ts). Added board-access.test.ts, which runs the real membership read and the real start date rule.

Decision table (readBoardAccess):
- Before 2027-02-01 (Eastern midnight): everyone, "yes". Same date check as every gated feature (isFeaturePremium).
- Switch mock-draft-boards off: everyone, "yes".
- From the date, switch on:
  - paid member (including renewal underway or grace days): "yes"
  - owner or admin (is_admin): "yes"
  - role with mock_draft.publish_board: "yes"
  - free account: "no"
  - suspended, no publish permission: "no"
  - membership or settings read fails: "unknown", never "member"
  - read fails but the publish permission is read and held: "yes"
  - permission read fails: it counts as not held, so the membership answer stands
- Suspended account that holds publish_board: the function answers "yes" (hasPermissionForUser does not look at suspension). Room entry is where suspension is enforced, and I did not verify or change that here.

MD-T077: files
- lib/membership/plus-page.ts: mockDraft input, mockBoards in the model, notice line, "What stays free?" answer, MOCK_BOARDS_SENTENCE.
- components/membership/plus-page-view.tsx: masthead sentence, new section, hides "Game Plan is the first Beacon Plus feature" when this is sold.
- components/membership/plus-page-data.ts: reads isMockDraftEnabled, false on failure.
- app/plus/page.tsx: meta description.
- lib/membership/ad-state.ts: loadMockBoardsSold, and a mock draft sentence in loadMembershipCost. That sentence also reaches /llms.txt, /llms-full.txt, /about and /contact.
- Tests: plus-page-view.test.tsx, plus-page-data.test.ts, app/plus/page.test.ts, ad-state.test.ts, each with the switch off (absent) and on (present).

lib/llms/context.ts was not edited. Its text is constant and cannot be gated; the llms files get the gated sentence through the cost sentence.

Every line is hidden while the mock draft switch is off or unreadable. The selling lines also hide while the ranking boards switch is off; "Mock drafts themselves are free." shows whenever mock drafts are on. Like the other Plus copy, they do not depend on membership sales being on.

New sentences (DATE is February 1, 2027)
1. Beacon Plus also lets you draft from your own rankings, or a staff member's, in any mock draft. (/plus masthead and meta description)
2. Everyone can use their own rankings, or a staff member's, in mock drafts until DATE. (/plus notice, before the date)
3. Your rankings in mock drafts (section heading)
4. Mock drafts are free. With Beacon Plus you can draft from your own rankings, or a staff member's, in any of them.
5. Until DATE, everyone can.
6. Mock drafts themselves are free. ("What stays free?")
7. From DATE you need Beacon Plus to use your own rankings, or a staff member's, as your player order in one.
8. You need Beacon Plus to use your own rankings, or a staff member's, as your player order in one.
9. Mock drafts are free. Until DATE, everyone can also use their own rankings, or a staff member's, in them. From that date you need Beacon Plus to do that. (about, contact, llms files)
10. Mock drafts are free. To use your own rankings, or a staff member's, in them you need Beacon Plus. (same places, from the date)

Checks
- npx tsc --noEmit -p . : clean.
- npx eslint on the ten code and test files touched: clean.
- npx vitest run lib/membership lib/llms board-access.test.ts components/membership app/plus app/llms.txt app/about app/contact: 71 files, 1511 tests passed.
- npx vitest run guard.test naming.test: 11 files, 71 tests passed.

Not verified
- Nothing viewed in a browser or with a screen reader.
- /contact, /llms.txt and /llms-full.txt revalidate hourly, and /about has no revalidate setting of its own, so a change to the mock draft switch can show late there. Saving the mock draft settings revalidates only /admin/mock-draft. If the lead wants it immediate, app/admin/mock-draft/actions.ts should also revalidate /plus, /about, /contact, /llms.txt and /llms-full.txt.

Left for the lead (outside my file list, named as selling surfaces in plan 12.19 or MD-T074's report)
plus-home-offer.tsx, plus-home-strip.tsx, home-game-plan-strip.tsx, plus-overview-block.tsx, plus-cockpit-line.tsx, member-status-panel.tsx, locked-game-plan.tsx, lib/legal/membership-facts.ts, app/terms/page.tsx, the link description in lib/llms/llms-txt.ts (line 148), and any membership email that lists benefits. Any of these must be gated on isMockDraftEnabled.

Waiting for the morning
Nothing. No database row drives any of these listings, so there is no SQL.
