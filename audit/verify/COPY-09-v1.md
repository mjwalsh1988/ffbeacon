Verification of audit/findings-raw/COPY-09.md. Checked by reading the code and searching the test files. "Partly" in a reason means the finding stands but some of its claims do not.

Most important corrections to the findings
- COPY-09-53: the proposed text breaks a test, and the cited line is wrong.
- COPY-09-50: a test the finding missed would stop testing anything.
- COPY-09-29: the save error string it changes is never shown.
- COPY-09-36: the phone directions are not only awkward, they are wrong. The menu button is in the bottom bar.
- COPY-09-01: deleting the line leaves an unused icon import, and lint must finish with no warnings.

### COPY-09-01
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: app/my-beacon/account/page.tsx:235 prints "End-to-end encrypted sessions" as fixed text. The same page reads the session token out of a cookie on the server (getCurrentSessionId), so the server can read the session and the term is wrong.
- Fix check: safe with this change: also remove ShieldCheck from the import on line 4, because line 234 is its only use in the file. The heading row still lays out correctly with one child.
- Duplicate of: none

### COPY-09-02
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: The rows in sessions-list.tsx:53-95 hold text only. The one button, at lines 110-120, calls revokeOtherSessions, which signs out every other session. Both quoted lines promise a control for one device that does not exist.
- Fix check: safe with this change: use the button's exact words, "Do not recognize one? Sign out other sessions."
- Duplicate of: none

### COPY-09-03
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: app/donate/page.tsx:88-90 says "there is nothing locked". The code has a paid Game Plan (components/membership/locked-game-plan.tsx, lib/membership/game-plan-gate.ts), and line 43 of the same page says "Most of it is free". Whether the paywall date has already passed is a stored setting that was not read, but the line is wrong once it does.
- Fix check: safe as proposed. It matches Terms section 9, which says a donation does not include a membership or add features. No test pins the text.
- Duplicate of: none

### COPY-09-04
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes, the paragraph is lines 178-191
- Reason: outcome starts as "unknown" at line 62 and stays there for a bad id, a refused rate limit slot and a failed Stripe read. All three print "there is no session in this link", which is false for the last two. The code comment at lines 76-80 says a refusal should not cast doubt on the payment.
- Fix check: safe with this change: also change the panel title "Nothing to confirm here" at line 144, which gives the same wrong message in the same states.
- Duplicate of: none

### COPY-09-05
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes. One more place was missed: lib/llms/llms-full-txt.ts:132, "the seven-day move beside each one"
- Reason: components/rankings-table.tsx:39-45 states that no 7-day field reaches the table, and its columns are "Rank 30d" and "Value 30d". A 7-day list survives only in the Market movers panel. The two quoted lines describe a column that is gone.
- Fix check: safe as proposed. Do not touch app/about/page.tsx:417 or lib/llms/context.ts:56, which explain how a seven-day move is measured. No test pins the changed text.
- Duplicate of: none

### COPY-09-06
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: app/my-beacon/page.tsx:62 is "Rankings boards" (/my-beacon/rankings) and line 88 is "Rankings board" (/rankings). They are two headings on one page that differ by one letter. Glossary item N5 gives "My Rankings" and "Rankings".
- Fix check: safe with this change: the side menu and the breadcrumb still say "Rankings Boards" (lib/nav-tree.ts:288, lib/breadcrumbs.ts:66), so change them in the same pass or the card and the menu will disagree.
- Duplicate of: none

### COPY-09-07
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The header button at line 351 renders only the short label. Partly: it is not true that nothing explains the columns. The hidden caption does, and each cell already carries hidden words such as "places gained over the last 30 days" and "points clear of the next RB". The gap is real for "OVR Rank" and for a reader moving along the headers.
- Fix check: safe with this change: the full term will be repeated as a reader moves between columns and the cells already say it, so keep each one to a few words. "Overall" for "OVR Rank" is safe. The detail sheet tiles need the same terms.
- Duplicate of: none

### COPY-09-08
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 295-303
- Reason: The caption is about 470 characters, lists every column and explains the method. The glossary says a caption should state what the table holds and its order. It is accurate and read once, so it is wordy and not misleading.
- Fix check: safe with this change: do it only together with COPY-09-07. No test pins the caption.
- Duplicate of: none

### COPY-09-09
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes, lines 490-498
- Reason: The paragraph says the top player in each tier "is ringed". TierCell uses the ss-tag-ink class, which app/globals.css:390 defines as a filled ink background. The 30-day columns are not explained in this paragraph.
- Fix check: safe as proposed. The fact that tiers can be any size is still in the page's question about tiers (lib/rankings/faq.ts).
- Duplicate of: none

### COPY-09-10
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: account/actions.ts:24, 56, 141 and 199 and identity-manager.tsx:114 return error.message unchanged. rankings/actions.ts:95 returns the database message, and avatar-uploader.tsx shows error.message whenever the thrown value is an Error.
- Fix check: safe with this change: map the useful cases first (weak, leaked or reused password, address already in use, too many emails sent). The finding gives no text for line 24, so add "We could not sign out your other sessions. Try again." The photo uploader and the connect step run in the browser, so their raw message cannot be logged on the server without new code.
- Duplicate of: none

### COPY-09-11
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: Lines 431, 490, 510, 684 and 770 fall back to a bare "-" with no hidden words, while the tier, gap and trend cells in the same file add words to their dashes. lib/rankings-board.ts:378 sets value to null when no value is found, so the state is possible. The project rule is that a missing value is said in words.
- Fix check: safe with this change: "Free agent" matches the community and defender rankings pages, so use it here too. An aria-hidden dash with hidden words is fine because the dash is not a figure.
- Duplicate of: none

### COPY-09-12
- Verdict: NEEDS OWNER INPUT
- Severity after review: Suggestion
- Location correct: yes
- Reason: The string is at app/my-beacon/layout.tsx:157 and shows on every My Beacon page. The first sentence can be shortened safely. The second is a line the site uses on purpose in many places (the home, tools, games and guides pages all say "by eye or by ear"), so dropping it is a brand choice. Question for the owner: should the My Beacon header keep "Same clarity, by eye or by ear", or drop it there because it repeats on every page?
- Fix check: safe as proposed if the owner agrees. No test pins it.
- Duplicate of: none

### COPY-09-13
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The card says "Sleeper leagues" and "handle", while the page is titled "My Sleeper Leagues" and asks for a "Sleeper username". "The deep view" is not explained anywhere on the dashboard.
- Fix check: safe with this change: update beacon-rail.test.tsx:28, as the finding says. Glossary item N6 also covers the menu and the breadcrumb, so change them together.
- Duplicate of: none

### COPY-09-14
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both strings are at lines 63 and 70 as quoted. The shorter versions keep every fact.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-09-15
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The card names reviews only, while app/my-beacon/orders/page.tsx shows a membership summary and its helper says "Every review and membership".
- Fix check: safe as proposed
- Duplicate of: none

### COPY-09-16
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The four strings are at lines 95, 108, 115 and 121 as quoted. "The shape", "the read" and "What broke today" are unclear to a new reader. "Projected wins" follows glossary item T1.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-09-17
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The strings are at lines 154, 167 and 179. The middle one is also not accurate: the list includes League Pulse, whose league pages use the league's own format, and The Beacon Brief, which is news.
- Fix check: safe with this change: "These use your saved format and source" keeps the same inaccuracy. Use "Rankings and trade tools use your saved format and source."
- Duplicate of: none

### COPY-09-18
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The three strings are at lines 198, 204 and 215. The sign-out section already has a hidden "Sign out" heading and a visible Sign out button, so the sentence adds nothing.
- Fix check: safe with this change: with the sentence gone the button moves to the left edge of its row, because the row uses justify-between. That is only a visual change.
- Duplicate of: none

### COPY-09-19
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The helper is at line 45 and the "Boards" row at lines 59-63. Format and source are shown directly below, so the first sentence repeats them.
- Fix check: safe with this change: on a phone the format and source controls are in the Menu drawer, not the header, so "in the header" is right only on wide screens. "Change your format and source in the header or the menu." covers both.
- Duplicate of: none

### COPY-09-20
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Lines 47-52 give the button by its place on screen and explain the bar, which bookmarks-manager.tsx:111-115 explains again on the same page.
- Fix check: safe with this change: "Save any page" is not quite true. components/app-shell/app-shell.tsx:68 leaves the button off the home page and off pages that draw their own trail. Say "Save most pages". Keep it in step with the bookmark panel finding in COPY-01.
- Duplicate of: none

### COPY-09-21
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The text is as quoted and says the same state twice. The header control's visible word is "Bookmarks" (bookmarks-launcher.tsx:93), so the new wording points to a real control.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-09-22
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both strings are as quoted. The first again finds the button by its place on screen.
- Fix check: safe with this change: as in COPY-09-20, the button is not on every page, so write "Press the bookmark button after a page's breadcrumb trail".
- Duplicate of: none

### COPY-09-23
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The three dialogs share the title "Remove this bookmark?". Partly: the sentences are not identical. bookmark-bar.tsx:293 says "comes off your bookmark bar", the other two say "comes off your bookmarks". The new text still names the bookmark, which a screen reader user needs.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-09-24
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Every listed line holds a string of the kind described. "That is not a direction." can only be reached by a malformed request, because both callers send "earlier" or "later".
- Fix check: safe as proposed. Keep ok: false on the "removed" case, because the comment at line 238 explains why it is reported. No test pins these strings.
- Duplicate of: none

### COPY-09-25
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both paragraphs link to /tools/custom-rankings with different descriptions, and neither uses the name Beacon Ranker.
- Fix check: safe with this change: an overall board covers offensive positions unless defenders are added, so "Rank every player" overstates it. Use "Rank all positions together or one at a time, with optional tiers."
- Duplicate of: none

### COPY-09-26
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The three strings are at lines 70, 83 and 90. The options read "Overall (every offensive position)" and "Linebackers (LB)", so "Players" fits as the label and is plainer than "Covers".
- Fix check: safe as proposed. No test looks for "Covers", and the field keeps its description.
- Duplicate of: none

### COPY-09-27
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The two notes are at lines 92-96. The text is the description of the filter group and not a live announcement. The live message is a separate string in board-editor.tsx:485-494.
- Fix check: safe with this change: the second note loses the fact that each row shows two ranks. Keep it short: "Each player shows an overall rank and a position rank. Choose a position to see only those players." Use "to reorder or remove players or change tier lines" in the first one.
- Duplicate of: none

### COPY-09-28
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The field label says "tier break" while its button says "Add line" and every message says "tier line". "Bands" appears only in the helper.
- Fix check: safe as proposed. The tests use "tier breaks" only in titles.
- Duplicate of: none

### COPY-09-29
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Partly. The empty board message is real and can be shorter. The save error string is never shown: SaveIndicator prints the server error whenever there is one, and every path that sets the error state also sets that error text. What a reader gets is "Could not save your changes. Please try again." from actions.ts, with no button to try again.
- Fix check: safe with this change: put "We could not save your changes. We will try again on your next change." where the reader will hear it, which is the player save error. Do not use it for a failed name or tier label save, because that change is not queued again.
- Duplicate of: none

### COPY-09-30
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The helper, the inline line and the dialog are as quoted, and the two warnings repeat each other.
- Fix check: safe with this change: the board saves the format and that is what lets it count toward the community rankings, so say "The format you pick is saved with this board and does not change your site setting." Keep "This cannot be undone."
- Duplicate of: none

### COPY-09-31
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The strings are as quoted. The code already handles one player against several. The privacy promise is kept.
- Fix check: safe with this change: "Add 5 more players to count" does not say what counts. Use "Add 5 more players and this board will count toward the community rankings."
- Duplicate of: none

### COPY-09-32
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The strings are returned from the listed lines. The scope error at line 82 cannot be reached, because an unknown scope is turned into "overall" just above it.
- Fix check: safe with this change: a reload does lose unsaved edits, because the board lives in page state until a save works. Say "Reload the page. Changes since your last save will be lost." For the save error see COPY-09-29.
- Duplicate of: none

### COPY-09-33
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: lib/ranking-boards/beacon-comparison.ts:135 inserts "positional rank" into three visible notes. Glossary item T13 gives "position rank".
- Fix check: safe as proposed
- Duplicate of: none

### COPY-09-34
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Pos #" and "Val 30d" are at lines 140, 147 and 150, "OVR" at 389 and "RB#5" at 731. The spoken name of each button already adds the long label in brackets, so the main gain is for sighted readers and for "OVR", which has no full form.
- Fix check: safe with this change: keep the visible words at the start of each spoken name, as the comment at line 252 requires. The button row scrolls sideways and does not wrap, so wider labels do not break it.
- Duplicate of: none

### COPY-09-35
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The three strings are as quoted.
- Fix check: safe with this change: phones have "Sort by" buttons and no sortable column titles, so write "Sort by any column" in place of "Choose a column title to re-sort".
- Duplicate of: none

### COPY-09-36
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: Worse than reported. The phone hint says the menu button is at the top left of the header, but the phone menu is opened by the Menu button in the bottom bar (components/mobile-tab-bar.tsx:142-152, components/app-shell/app-mobile-nav.tsx:4). A reader who follows the directions will not find it.
- Fix check: safe with this change: say "Open Menu in the bottom bar and choose a Format." Keep the format names in the first sentence, since they may help search. No test pins the text.
- Duplicate of: none

### COPY-09-37
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The strings are as quoted. The new first line matches the code, which drops players under five percent of the top value (lib/rankings/insights.ts:61). The "as often as it holds" claim has no figure behind it on the page.
- Fix check: safe as proposed. Change line 171, the weekly version, to match.
- Duplicate of: none

### COPY-09-38
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The tile label is "Steepest cliff" with a detail of "Tier 1 down to tier 2". "Biggest tier drop" says what the figure is.
- Fix check: safe as proposed. The test names a code field and not the label.
- Duplicate of: none

### COPY-09-39
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Strength" is explained only in the hidden caption at lines 434-437. No visible explanation is on the page.
- Fix check: safe with this change: keep the heading at the start of the caption, because the page can hold several tables. Do not add hidden words to the "Movement" title: each cell already says "since the last rebuild" (MovementText, line 541).
- Duplicate of: none

### COPY-09-40
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both strings are as quoted and repeat themselves. The first paragraph is also the spoken name of the progress bar, so a shorter one helps there too.
- Fix check: safe as proposed. Keep the id on the paragraph.
- Duplicate of: none

### COPY-09-41
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The "Projected" title gives no unit. The caption does say "projected rest-of-season IDP points". Partly: the quoted error is cut short, since it already ends "Try again in a few minutes."
- Fix check: safe with this change: there is no visible line above the tables. The page's explanation is below them and already says "projected points for the rest of the season". Also change the panel title "No defenders ranked yet", which shows when the load failed.
- Duplicate of: none

### COPY-09-42
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The panel title is "Profile photo" while the buttons, the messages, the alt text and the file field say "avatar". The counter prints a slash.
- Fix check: safe with this change: leave the bucket name, the file path and the avatar_path column alone. The page description at profile/page.tsx:14 also says "avatar".
- Duplicate of: none

### COPY-09-43
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The strings are as quoted. "Magic links" is used here while the rest of the site says "sign-in link".
- Fix check: safe as proposed
- Duplicate of: none

### COPY-09-44
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The strings are as quoted, and the last one gives no next step. It is reached only by an account with a password and no email address, which is rare.
- Fix check: safe with this change: "Contact us" needs an address. Use the site's contact email.
- Duplicate of: none

### COPY-09-45
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The strings are as quoted. The comment on updateEmail (account/actions.ts:31-33) says both addresses must confirm, so the new text matches what the code expects. The setting itself was not read.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-09-46
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The page ignores the error from get_my_active_sessions and turns it into an empty list, so a failed read says "No active sessions". The spoken button name does not contain the visible words together, and it also hides "Signing out..." while the action runs.
- Fix check: safe with this change: when the list is empty the tile would read "On 0 browsers or devices". Show "Not available" there.
- Duplicate of: none

### COPY-09-47
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The three strings are as quoted. The page's test does not pin them.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-09-48
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Starts from" does not say the reader places an order there, and "the trade calculator" is Signal Check.
- Fix check: safe with this change: keep the product names the glossary requires: "No orders yet. Order a Personal Team Review from a team's Game Plan, or a Trade Review from a Signal Check result."
- Duplicate of: none

### COPY-09-49
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Partly. The trade helper is wordy. The membership link's "as it stands today" has a job: the lines above it give the terms as they were when ordered.
- Fix check: safe with this change: use "See your membership today" so the difference from "Renewal when ordered" is kept. The trade line is safe as proposed.
- Duplicate of: none

### COPY-09-50
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The strings are as quoted and are read with each choice. "Pays on Stripe's secure page" has no subject.
- Fix check: safe with this change: "confirmed right away" can be false. The checkout does not limit payment types, and app/actions/commerce.ts:79 has a message for a bank payment that is still settling. Use "Your order is confirmed when the payment goes through." Also update components/membership/checkout-form.test.tsx:257, which checks that "No payment method is switched on" is absent and would no longer test anything.
- Duplicate of: none

### COPY-09-51
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The strings are as quoted at lines 173, 252 and 255. The four server messages are on the lines given.
- Fix check: safe with this change: "your PayPal name" could be read as a username. "Transaction ID or the name on your PayPal account" is clear and only a little longer. donate-form.tsx:390 uses the same "switched off at the moment" wording.
- Duplicate of: none

### COPY-09-52
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The hint is one long fragment with no instruction, as quoted.
- Fix check: safe with this change: the new text drops the invitation to add anything else, which the label "Anything we should know?" asks for. Add "Add anything else that matters to you."
- Duplicate of: none

### COPY-09-53
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: no, corrected to components/membership/member-welcome.tsx:45
- Reason: The text is as quoted. The heading above it already says "Your payment is going through", so the first sentence can sound like a problem right after paying.
- Fix check: risky because components/membership/member-page-states.test.tsx pins "A bank payment can take a few business days, and we email you when it clears." The proposed "we will email you" breaks it. Keep that sentence exactly as it is and change only the first two.
- Duplicate of: none

### COPY-09-54
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The same sentence is in both files. It already gives a next step, so this is only about matching the shared pattern.
- Fix check: safe with this change: components/commerce/order-sheet.test.tsx:112 looks for "could not be loaded" and must change too, as the finding says. app/my-beacon/membership/page.tsx:308 has the same pattern for payments.
- Duplicate of: none

### COPY-09-55
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Partly. The card helper and the page helper are wordy. The hidden text on "Other" is not extra: the code comment says it is there to tell a reader that a field appears after the choice.
- Fix check: safe with this change: keep ", opens a box to type your own amount", and keep "Cents are fine."
- Duplicate of: none

### COPY-09-56
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The strings are as quoted, and the glossary name is "The Beacon Brief". The new refund line agrees with Terms section 9, which says donations are not refunded and asks the reader to email about a duplicate or mistaken charge.
- Fix check: safe with this change: Terms says "we will try to put it right", so use that in place of "we will sort it out", which promises more. The similar phrase pinned in lib/email/donation-emails.test.ts is in the email and is not affected.
- Duplicate of: none

### COPY-09-57
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes, but the list is short. About 45 files under app and components have such a label, including the login and reset password forms
- Reason: Buttons on the site use both styles, and the glossary calls the version without dots cleaner. The dots are allowed characters and nothing is broken.
- Fix check: safe as proposed. No test file contains the listed dotted labels. Leave the separate status sentence "Placing your order." at checkout-parts.tsx:234 alone.
- Duplicate of: none

Not checked
- Live pages. Both GET requests made (to /plus and /donate) were answered with status 429, so nothing here was confirmed on the live site.
- Whether the Game Plan paywall date has passed (COPY-09-03), because it is a stored setting.
- The sign-in service's email change setting (COPY-09-45) and the exact error messages it returns (COPY-09-10).
- How often a team or a value is missing on the rankings (COPY-09-11).
- Which payment types the payment provider offers at the review checkout (COPY-09-50).
- Layout at narrow widths, and how any screen reader speaks the new text.
