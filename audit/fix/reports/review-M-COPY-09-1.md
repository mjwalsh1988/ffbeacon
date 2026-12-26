Review M-COPY-09-1 (audit #193 to #199). Read-only review of the uncommitted change. Not checked in a browser.

VERDICTS
- #193: not safe until finding 3 is fixed (one attribute).
- #194: not safe until findings 1 and 2 are fixed. Every edit already made is correct.
- #195: safe to ship as built.
- #196: safe to ship as built. Finding 6 is a small follow-up.
- #197: safe to ship as built for the places the brief lists. Finding 4 is the same fault one file over.
- #198: not safe until finding 5 is fixed (one string).
- #199: safe to ship as built.

FINDINGS

1. #194, should fix. lib/guides/fantasy-football-terms.ts:1133-1138. The public glossary still has the term "Rank 7d and Value 7d" under "Terms you will only see on FF Beacon". Those columns no longer exist. The builder edited this guide's page.tsx and missed its data file. Nothing else in app, components or lib uses the id. Replace with:
   id: "rank-30d-value-30d"
   term: "Rank 30d and Value 30d"
   first body line: "Rank 30d is how many ranking spots a player has moved over the last 30 days. Value 30d is how much his value has changed across the same window, as a percentage."
   Leave the second body line alone. An outside link to #rank-7d-value-7d would land at the top of the page; keep the old id if that matters.

2. #194, should fix, needs a DATABASE STEP. The Signal Guide help panel content for the rankings page is in the database (guide_entries, page_id ca0ef0bc-d09b-4831-a221-643b7a84ec3f). A read-only query found four published rows that still make the seven-day claim:
   - 0ed3f347-812a-4d11-86d7-11165e1684bd, heading "Rank 7d": change heading and body "Rank 7d" to "Rank 30d", "the last seven days" to "the last 30 days".
   - 17f478be-8055-492a-b729-4e85a2571d9a, heading "Value 7d": "Value 7d" to "Value 30d", "Rank 7d" to "Rank 30d", "the last seven days" to "the last 30 days".
   - b80ed33c-fd73-4e07-be95-4ea83a5cd55d, "Why do some players show a dash instead of a trend?": "The Rank 7d and Value 7d columns" to "The Rank 30d and Value 30d columns", "the last seven days" to "the last 30 days".
   - ea0df85e-acde-457e-98e4-9e0a7c04dd09, "How do I see a player's full breakdown?": "both 7-day trends" to "both 30-day trends".
   Update by id, with a replace on those words only. The builder's report says "No DATABASE STEP"; that is not right for this issue.

3. #193, should fix. app/my-beacon/account/sessions-list.tsx:115. The new sentence uses the button's visible words, "Sign out other sessions", but the button has aria-label "Sign out all other sessions besides this device". A screen reader user who searches for the words in the sentence does not find them, which is the fault the issue describes, and the visible label is not contained in the accessible name (WCAG 2.5.3). Delete the aria-label line. The visible text already says it.

4. #197, should fix. app/my-beacon/profile/actions.ts:55 and 68 still return authError.message and prefsError.message to the member, and profile-form shows them. The brief does not list this file, and no other brief I searched covers these lines, so the fault will be lost if it is not fixed here. For both: log the code and message with console.error("[profile] save failed", ...), and return "We could not save your profile. Try again."

5. #198, should fix. components/rankings-table.tsx:694. "No value" in the phone's third column. The same table says "No market value" in its other three places, the project rule names "No market value", and approved issue #867 replaces "No value" elsewhere because it can sound like the player is worthless. Replace with:
   <span className="font-sans text-xs text-ink-muted">No market value</span>
   It wraps inside the narrow column. Update the test in finding 8 to match.

6. #196, minor. components/rankings-table.tsx:298-299. The table's screen reader caption still says "Tier is worked out from the value cliffs inside each position, so a tier of two and a tier of eleven are both normal." The brief names only rankings-view.tsx, so this is outside its listed location, but it is the same explanation and the same jargon the issue objects to, and only screen reader users get it. No other brief mentions it. Replace that sentence with: "Tier groups players of similar value at the same position."

7. #193, minor. app/my-beacon/account/page.tsx:151. The description always says "Sign out other sessions", but the button is drawn only when there is another session. With one session it points to a control that is not there. With two or more, the same sentence is already beside the button. The verifier's wording was applied as written, so this is a refinement: "Each row is a browser or device with an active FF Beacon session."

8. #198, minor. components/rankings-table-missing.test.tsx:36-40. toContain("No market value") passes if any one of three places has it, so the wide cell or the phone line could regress unseen. The detail sheet is not covered. Count the occurrences, and check the aria-hidden dash is followed by the sr-only words in the wide cells.

9. #197, minor. lib/auth/account-error-messages.ts:63-68. email_conflict_identity_not_deletable is a refusal that will not change on a retry, and the fallback says "Try again." Add: "We could not disconnect that account, because its email address is used by another FF Beacon account."

10. #197, minor. No test calls the changed actions. The mapping functions are tested, but nothing proves revokeOtherSessions, updateEmail, changePassword, unlinkProviderIdentity or createBoard stopped returning the raw message. Add one test per action with a mocked Supabase error whose message is "relation auth.tokens missing", asserting that text is not in the result.

11. #197, minor, not caused by this change. connectErrorMessage's "already connected" case will probably not be reached: Supabase normally reports that conflict after the provider redirect, at /auth/callback, not from linkIdentity. The callback reads only `code`, so the member would land on /login?error=missing_code with "That sign-in link was incomplete." This is from reading the code and was not reproduced. The callback belongs to another builder. Pass it on.

ANSWERS TO THE QUESTIONS ASKED

#194
- The edits are correct. The board, its phone rows and its detail sheet use 30-day rank and value movement only. The dynasty, superflex, terms and trade guide sentences, both share image routes, the About, author, dashboard and /rankings lines and the llms text all describe that board.
- The trade guide rewrite is justified. Its old second half said the player's page "adds the thirty-day move", which would have repeated the first half. No fact was lost that matters to the sentence.
- Correct seven-day uses left alone: the Market movers panel, the Brief desk value movers, Long Shot, Game Plan movers, the admin review screens. None was wrongly changed.
- Searched app, components, lib and public. Finding 1 is the only visitor-facing claim left there. Finding 2 is the only one found in the guide tables.

#195
- The dashboard card, side menu, breadcrumb, page title (already "My Rankings") and the Signal Guide page name agree. The public page is "Rankings" in the menu, breadcrumb and dashboard card. aria-current is matched by address, not label, so it is unaffected.
- Leftover old names are outside #195, whose owner note names the cards, side menu and breadcrumb. Approved Low issue #710 covers lib/site.ts and app/games/page.tsx.
- Places still using the old name as a label or heading:
  - lib/site.ts:151 (site search) and 590 (footer): "Rankings Board". In #710.
  - app/games/page.tsx:109: tile "Rankings board". In #710.
  - app/about/page.tsx:187 and 275: tiles "Rankings board". Not listed in #710.
  - app/author/michael/page.tsx:251: tile "Rankings board". Not listed in #710.
  - app/guides/fantasy-football-terms/page.tsx:651: link label "Rankings board". Not listed in #710.
  - lib/llms/llms-full-txt.ts:126: heading "Rankings boards". Not listed in #710.
  Add the last four files to #710's work.
- Buttons and links that use the words in a sentence ("Open the rankings board", "See the rankings board", "Every rankings board") are ordinary descriptions and can stay.
- Watch #994: its proposed fix would label a dashboard side panel row "Rankings boards", which brings the old name back. Use "My Rankings" there.

#197
- Every changed path returns a fixed sentence. Unknown codes get a safe fallback. No raw provider or database message is returned from the listed places.
- One shared map with lib/auth/login-errors.ts is not needed. That file is a fixed set of codes allowed in a URL, and the two share no codes or sentences.
- Errors are announced: each form shows them in role="alert" inside a live region.

#198
- "Free agent" matches the community rankings, as the verifier asked. Board rows are players only.
- "No market value" can be untrue when the value reads fail, because lib/rankings-board.ts ignores an error on the fallback value read. That is approved issue #70, not this one. When #70 is built, a failed read must not reach these words.

#199
- The md to lg change is not in the brief or the verifier's notes, but it is correct and needed. The bottom bar, the drawer and the phone header are all lg:hidden, and the "Values" control is in a strip that is hidden until lg. At md to lg the old breakpoint would have sent readers to a control that is not on screen.
- Exactly one of the two sentences shows at every width. No data becomes unreachable.
- The format names sentence is unchanged.

CHECKS RUN
- vitest on the two new test files plus the nav tree, breadcrumb, llms, guides and rankings component tests: 17 files, 241 tests passed.
- eslint on the changed files: clean.
- tsc: one error, outside this change: lib/calculate-projection-accuracy.ts(451,38), 'unfinishedFrom' is possibly 'null'.
- One read-only query on guide_entries and site_layout_settings. Nothing was written to the database.
