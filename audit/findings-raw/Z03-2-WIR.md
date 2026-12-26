Reviewed: 105 files, 14996 lines. Skipped: nothing.

### Z03-2-WIR-01
- Category: Wiring
- Severity: Low
- Title: Two membership access checks are tested but no page uses them
- What is wrong: The file that decides who has Beacon Plus access holds two yes-or-no checks that no part of the site calls. Only the tests call them. A comment in a neighboring file still says one of them is "the only rule for who may open the page", which is no longer true. The tests can keep passing on these two checks while the checks the site really uses change, and a future developer may trust the wrong one.
- Location: lib/membership/access.ts:167 (hasFeatureAccess), lib/membership/access.ts:204 (hasFeatureAccessForUser); outdated comment at lib/membership/game-plan-gate.ts:4
- Evidence: A search of every .ts and .tsx file finds hasFeatureAccess called only in lib/membership/access.test.ts and app/leagues/[league_id]/game-plan/locked.test.tsx, and hasFeatureAccessForUser only in lib/membership/access-for-user.test.ts. The live code uses getMembershipAccess (for example lib/membership/ad-state.ts:63, components/league-shell/read-plus-mark.ts:24) and readFeatureAccessForUser (app/api/og/blueprint/[league_id]/[roster_id]/card.tsx:212).
- How checked: code trace only
- Proposed fix: Remove the two functions and point their tests at getMembershipAccess with isFeaturePremium, and at readFeatureAccessForUser. Or make the Game Plan page call hasFeatureAccess again so the comment is true. Correct the comment either way.
- What the fix could break: Nothing a visitor sees if the functions are removed. Three test files need rewriting, and care is needed not to lose their coverage of the failed-read and suspended-account cases.
- Needs database change: no
- Effort: small
- Confidence: high, because the search covered all TypeScript files and found only test callers

### Z03-2-WIR-02
- Category: Wiring
- Severity: Suggestion
- Title: The "we updated your review" email has a place for a note that is never filled
- What is wrong: The email a customer gets after a delivered review is changed can show a box headed "From FF Beacon" saying what changed. The only place that sends this email passes no note, so the box never appears. The customer is told only that something changed and must reread the review to find it.
- Location: lib/email/order-emails.ts:643 and :646 (builder starts at :636); the only sender is app/admin/orders/actions.ts:863
- Evidence: `extra.note ? emailQuoteCard([{ label: "From FF Beacon", value: extra.note }]) : ""` against `emailCustomer(admin, order, "E12", {}, "admin", userId)`
- How checked: code trace only
- Proposed fix: Add an optional "What changed" field beside the existing notify choice in the admin delivery editor and pass it as the note. If that is not wanted, delete the note lines from this one email.
- What the fix could break: Little. A new field needs a length limit and server validation like the other admin note fields.
- Needs database change: no
- Effort: small
- Confidence: high, because there is one sender and it passes an empty object

### Z03-2-WIR-03
- Category: Wiring
- Severity: Suggestion
- Title: Small unused leftovers in the store and membership ad code
- What is wrong: Three type definitions are exported and used nowhere. Four membership ad blocks also accept a heading level setting that only the tests set, so every real page uses the default. None of this affects visitors. It is extra code to read past.
- Location: lib/commerce/intake.ts:51 (IntakeInput), lib/commerce/intake.ts:57 (TradeIntakeInput), lib/commerce/types.ts:41 (ManualMethod); components/membership/plus-home-strip.tsx:12, plus-league-note.tsx:12, plus-overview-block.tsx:17, review-league-note.tsx:11 (headingLevel)
- Evidence: Each type name appears once in app, components, lib and scripts, at its own definition. The four real uses (components/membership/plus-home-offer.tsx:27, components/membership/league-plus-slot.tsx:90 and :104, app/leagues/[league_id]/page.tsx:1995) pass no headingLevel; components/membership/plus-ads.test.tsx is the only file that does.
- How checked: code trace only
- Proposed fix: Delete the three types. Remove the headingLevel prop from the four blocks, or keep it on purpose for future placements.
- What the fix could break: Only the assertions in plus-ads.test.tsx that check for an h3.
- Needs database change: no
- Effort: small
- Confidence: high, because each name was searched for across the source folders

Outside my piece
- lib/membership/grants.ts:354, :390, :514 and lib/membership/renewal-start.ts:65 call notifyMembershipAdmin with null in place of the store settings. adminEmailFor (lib/commerce/notify.ts:36) then uses the ADMIN_NOTIFICATION_EMAIL variable or the built-in address, so these four Beacon Plus warnings ignore the "Admin email" saved on the store settings screen. The other membership notices (lib/membership/renewals.ts:307 and :343, lib/membership/hold-emails.ts:129) pass the settings. It matters only if the saved address differs from the fallback, which was not checked.
