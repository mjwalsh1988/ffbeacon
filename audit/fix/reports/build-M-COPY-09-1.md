Build report M-COPY-09-1. Nothing committed. No DATABASE STEP.

#193 sessions panel
- app/my-beacon/account/page.tsx: "Each row is a browser or device with an active FF Beacon session. Do not recognize one? Sign out other sessions."
- app/my-beacon/account/sessions-list.tsx: "Do not recognize one? Sign out other sessions."

#194 seven-day claims, now 30-day
Checked first: the rankings table columns are Rank 30d and Value 30d only, so every claim about the board was wrong. The Market movers panel on the board does have a "Last 7 days" view; that is real and unchanged.
- app/rankings/page.tsx: the other builder (#174) had already made it "with 30-day movement beside each one". Not touched.
- app/my-beacon/page.tsx: "Values, tiers, and 30-day movement for every format, from the source you picked."
- app/about/page.tsx: "Values, tiers, positional ranks, and 30-day movement, with a full profile behind every player."
- app/about/page.tsx and lib/llms/context.ts: "...so a 30-day move covers 30 real days."
- app/author/michael/page.tsx: "Values, tiers, and 30-day movement for every format, from a source you choose."
- app/api/og/page/[key]/route.tsx and app/api/og/rankings/[format]/route.tsx (generic card): "Every player ranked for your scoring, with 30-day movement beside each one so you can see who is climbing."
- app/api/og/rankings/[format]/route.tsx: "Updated daily, with 30-day movement beside every player"
- lib/llms/llms-full-txt.ts: "...positional rank and 30-day movement beside each one."
- Guides dynasty-strategy: "...how it moved over the last 30 days, so..."
- Guide fantasy-football-terms: "...positional ranks, and 30-day movement for whichever format you play."
- Guide superflex-strategy: "...every quarterback's value and its 30-day move, so..."
- Guide fantasy-football-trade-guide (rewritten, the old second half would have repeated itself): "The rankings on this site carry each player's value and how it moved over the last 30 days, so a falling price is easy to spot. The role you check on the player's own page."

#195 names
- Dashboard cards "My Rankings" and "Rankings" (app/my-beacon/page.tsx).
- lib/nav-tree.ts and lib/breadcrumbs.ts: "My Rankings". The public side menu entry and breadcrumb already said "Rankings".

#196 (components/rankings/rankings-view.tsx)
"Tier groups players of similar value at the same position, and the top player in each tier has a filled tag. Gap is how far the value falls to the next player at that position. Rank 30d and Value 30d show how a player's rank and value changed over the last 30 days."

#197 raw errors
- New lib/auth/account-error-messages.ts, mapped by error code. Raw code and message are logged (server for actions.ts and board create; browser console for connect and avatar, which run in the browser).
- "We could not sign out your other sessions. Try again."
- Email: "That email is already in use." / "Enter a valid email address." / "Too many emails were sent. Wait a few minutes and try again." / "Too many attempts. Wait a few minutes and try again." / "We could not change your email. Try again."
- Password: "That is already your password. Choose a different one." / "That password has appeared in a known data breach. Choose a different one." / "That password is too weak. Choose a longer or more varied one." / "Sign out, sign in again, then change your password." / "Too many attempts. Wait a few minutes and try again." / "We could not change your password. Try again."
- Connect: "That {Provider} account is already connected to an FF Beacon account." / "We could not connect {Provider}. Try again."
- Disconnect: "Can't disconnect your only sign-in method. Set a password first or link another provider." / "We could not disconnect that account. Try again."
- Board: "Could not create the board. Please try again."
- Avatar: "We could not upload your avatar. Try again." / "We could not remove your avatar. Try again."

#198 (components/rankings-table.tsx)
Checked: board rows are players only (no draft picks), so a null team is a free agent.
- Team: phone row and detail sheet show "Free agent"; desktop cell has aria-hidden dash plus hidden "Free agent". The detail sheet used to omit the team.
- Value: phone third column "No value"; phone second line "No market value" (it showed nothing before); detail sheet "No market value"; desktop cell dash plus hidden "No market value".

#199 (components/rankings/rankings-view.tsx)
- "Take these rankings into the free FF Beacon tools for your next trade or waiver claim."
- Phone: "Open Menu in the bottom bar and choose a Format." Wide: "Open Values in the header and choose a League format." The sentence with the format names is unchanged.
- Also fixed the hint breakpoint from md to lg, because the bottom bar and drawer show below lg.
- "View rankings", "Free tools".

Tests
- New lib/auth/account-error-messages.test.ts and components/rankings-table-missing.test.tsx.
- 19 related test files, 268 tests passed. tsc clean. eslint on changed files clean.
- Not checked in a browser. The rewritten error branches in the actions have no action-level test; the mapping functions are tested.

Noticed, not fixed
- The board table's screen reader caption (rankings-table.tsx) still says "value cliffs", and a code comment there mentions "ringed rows".
- "Rankings Board" is still the label in the footer and site search (lib/site.ts) and on tiles on the About, author, games and terms guide pages. /llms-full.txt has a "Rankings boards" heading.

## Review fixes

Findings 1, 3 to 10 of review-M-COPY-09-1.md applied. Finding 2 (database rows) is left to the orchestrator, so #194 still has a DATABASE STEP (this replaces "No DATABASE STEP" above). Finding 11 is another builder's file and was not touched. Sentences here replace the earlier ones where they differ.

1. lib/guides/fantasy-football-terms.ts (checked: the columns are "Rank 30d" and "Value 30d"). Id is now rank-30d-value-30d. Term "Rank 30d and Value 30d". "Rank 30d is how many ranking spots a player has moved over the last 30 days. Value 30d is how much his value has changed across the same window, as a percentage." Second line unchanged.
3. sessions-list.tsx: aria-label removed. The button's name is "Sign out other sessions" ("Signing out..." while working).
4. profile/actions.ts: both failures log "[profile] save failed" and return "We could not save your profile. Try again."
5. rankings-table.tsx phone third column: "No market value".
6. rankings-table.tsx caption: "Tier groups players of similar value at the same position."
7. account/page.tsx: "Each row is a browser or device with an active FF Beacon session." The sentence beside the button stays "Do not recognize one? Sign out other sessions."
8. rankings-table-missing.test.tsx now mounts the table and checks each place on its own: both wide cells (hidden dash then words), phone third column, phone second line (team, and value after sorting by Rank 30d) and the detail sheet.
9. email_conflict_identity_not_deletable: "We could not disconnect that account, because its email address is used by another FF Beacon account."
10. New app/my-beacon/account-error-actions.test.ts: every mapped code and an unknown code for updateEmail, changePassword and unlinkProviderIdentity, plus revokeOtherSessions, createBoard and both saveProfile failures. Exact sentences are asserted, so the raw message cannot pass.

Checks: affected tests passed (the two new files, account-error-messages, suspended-actions, profile page, guides, llms, suspension coverage). tsc and eslint clean. Not checked in a browser.
