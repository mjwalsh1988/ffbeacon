Covered: short interface text on the My Beacon dashboard and rail, bookmarks, My Rankings boards, the public rankings tables, profile, account, orders, checkout, membership welcome and donate pages. Read as code only, against audit/recon/microcopy-glossary.md. Inaccurate or misleading text comes first, then the rest by page. Paths are relative to C:\Users\mjwal\OneDrive\Desktop\ffbeacon. Bookmark panel, bookmark error, donate form and Sleeper username rule wording is already in COPY-01 and is not repeated here.

### COPY-09-01
- Category: Microcopy
- Severity: Medium
- Title: Account page claims "End-to-end encrypted sessions"
- Before: "End-to-end encrypted sessions"
- After: remove the line
- What is wrong: End-to-end encryption means the site itself cannot read the data. The code shows ordinary Supabase sign-in sessions, which are not that. The line makes a security promise the site does not keep.
- Location: app/my-beacon/account/page.tsx:235, /my-beacon/account
- Evidence: the text is fixed in the page, and nothing in the account code does end-to-end encryption.
- How checked: code trace only
- Proposed fix: delete the line and its icon. If a line is wanted there, use "Encrypted connection".
- What the fix could break: the spacing of that small panel. No test match for the text.
- Needs database change: no
- Effort: small
- Confidence: high, the term has a fixed meaning that this sign-in setup does not meet

### COPY-09-02
- Category: Microcopy
- Severity: Medium
- Title: Sessions panel tells you to sign out one device, but there is no such control
- Before: "Each row is a browser or device with an active FF Beacon session. Sign out anything you don't recognize." and "See an unfamiliar device? Sign it out right away."
- After: "Browsers and devices signed in to your account." and "Do not recognize one? Sign out all other sessions."
- What is wrong: Both lines tell the reader to sign out one device. The only control is "Sign out other sessions", which ends every other session. A screen reader user could search the list for a button that is not there.
- Location: app/my-beacon/account/page.tsx:151 and app/my-beacon/account/sessions-list.tsx:107, /my-beacon/account
- Evidence: sessions-list.tsx:111-120 has one button for all other sessions, and the rows have none.
- How checked: code trace only
- Proposed fix: replace both strings.
- What the fix could break: nothing found. No test match.
- Needs database change: no
- Effort: small
- Confidence: high, the component has only the one button

### COPY-09-03
- Category: Microcopy
- Severity: Medium
- Title: Donate page says nothing on the site is locked
- Before: "It is not a purchase, it buys no feature, and it unlocks nothing, because there is nothing locked."
- After: "It is not a purchase and it unlocks no features."
- What is wrong: Beacon Plus now locks the Game Plan, so "there is nothing locked" is false. The top of the same page says "Most of it is free". A donor could be confused about what is paid for.
- Location: app/donate/page.tsx:88-90, /donate
- Evidence: app/donate/page.tsx:43 says "Most of it is free", and components/membership holds the locked Game Plan.
- How checked: code trace only
- Proposed fix: replace that sentence only and keep the rest of the paragraph.
- What the fix could break: nothing found. The donation terms keep the same meaning.
- Needs database change: no
- Effort: small
- Confidence: high, the paid feature exists in the code

### COPY-09-04
- Category: Microcopy
- Severity: Medium
- Title: Donation page gives a wrong reason when it cannot confirm a payment
- Before: "This page confirms a donation by asking Stripe about it, and there is no session in this link to ask about. If you came here by hand, the donation page is where to start one."
- After: "To make a donation, open the donation page. If you already gave and no receipt arrives, email {contact address}."
- What is wrong: This text also shows when the link is good but Stripe did not answer, or when the request limit was reached. In those cases a real donor is told their link is empty. "Session" is also a technical word.
- Location: app/donate/thanks/page.tsx:178-190, /donate/thanks
- Evidence: outcome starts as "unknown" at line 62 and stays there when the limit is refused (line 88) or the Stripe read fails (line 90).
- How checked: code trace only
- Proposed fix: replace the paragraph, keep the link on "donation page", and use the CONTACT element already on the page. The line above it already says a donation could not be confirmed.
- What the fix could break: nothing found. No test match.
- Needs database change: no
- Effort: small
- Confidence: high, all three paths lead to the same text

### COPY-09-05
- Category: Microcopy
- Severity: Medium
- Title: Two pages still promise seven-day movement, but the rankings show 30 days
- Before: "Values, tiers, and seven-day movement for every format, from the source you picked." and "with the seven-day move beside each one"
- After: "Values, tiers and 30-day movement for every format, from your chosen source." and "with the 30-day change beside each one"
- What is wrong: The rankings table now shows change over 30 days, not seven. These lines describe a column that is no longer there.
- Location: app/my-beacon/page.tsx:89 (/my-beacon) and app/rankings/page.tsx:135 (/rankings)
- Evidence: components/rankings-table.tsx:108-109 and 121-122 list "Rank 30d" and "Value 30d" only.
- How checked: code trace only
- Proposed fix: change the dashboard line. In app/rankings/page.tsx change only the wrong words, because that sentence is a page intro. The same old claim is at app/about/page.tsx:276, app/author/michael/page.tsx:252, app/api/og/page/[key]/route.tsx:346 and app/api/og/rankings/[format]/route.tsx:97 and 169.
- What the fix could break: the /rankings intro may carry search value, so check it with SEO first. Check any other seven-day figure before changing the pages outside this area.
- Needs database change: no
- Effort: small
- Confidence: high, the column list is explicit

### COPY-09-06
- Category: Microcopy
- Severity: Medium
- Title: "Rankings boards" and "Rankings board" are two different links on one page
- Before: "Rankings boards" and "Rankings board"
- After: "My Rankings" and "Rankings"
- What is wrong: One opens the reader's own boards and the other opens the public rankings. They differ by one letter, which is very hard to hear. The glossary names are "My Rankings" and "Rankings".
- Location: app/my-beacon/page.tsx:62 and 88, /my-beacon
- Evidence: the two titles sit in the lists that build the dashboard cards.
- How checked: code trace only
- Proposed fix: change both titles.
- What the fix could break: nothing found. No test match on these titles in the dashboard.
- Needs database change: no
- Effort: small
- Confidence: high, glossary item N5 covers it

### COPY-09-07
- Category: Microcopy
- Severity: Medium
- Title: Rankings column titles are abbreviated with no full term
- Before: "OVR Rank", "Pos", "Pos rank", "Gap", "Rank 30d", "Value 30d"
- After: "Overall", "Pos", "Pos rank", "Gap", "Rank 30d", "Value 30d", each with its full term for screen readers
- What is wrong: A screen reader hears "Rank 30d" with nothing to say it means rank change over 30 days. "OVR" is jargon and "Rank" is not needed next to it. The short titles are fine to look at, but the full term must be available.
- Location: components/rankings-table.tsx:98-124 (titles) and 345-360 (header button), plus the detail sheet tiles at 775-776, /rankings/{format}
- Evidence: the header button renders only `<span>{col.label}</span>`, with no hidden text or aria-label.
- How checked: code trace only
- Proposed fix: add a `full` field to the columns and put it in sr-only text after the visible words, so the name still contains them. Full terms: ", position"; ", position rank"; ", value drop to the next player at the position"; ", rank change over 30 days"; ", value change over 30 days". Sighted readers get the terms from the line above the table (see COPY-09-09).
- What the fix could break: a screen reader may repeat the header with each cell, so keep the full terms short. No test match for the titles.
- Needs database change: no
- Effort: small
- Confidence: high, the header markup is plain text only

### COPY-09-08
- Category: Microcopy
- Severity: Medium
- Title: Rankings table caption is 470 characters long
- Before: "Player rankings. Sortable by rank, name, team, position, tier, value, the gap to the next player at the same position, 30-day rank movement, and 30-day value change. Tier is worked out from the value cliffs inside each position, so a tier of two and a tier of eleven are both normal. Gap is how far the value falls to the next player at the same position. Movement is measured over 30 days, because a week barely moves a rank. On mobile, tap a player row for full details."
- After: "Player rankings, with sortable columns. Tier groups players of similar value at one position."
- What is wrong: The caption is hidden text that a screen reader reads on entering the table. It lists every column, explains the method and repeats the text above the table. It is the longest helper text found in this area.
- Location: components/rankings-table.tsx:296-302, /rankings/{format}
- Evidence: an sr-only caption element with the full text.
- How checked: code trace only
- Proposed fix: replace the caption. Do this together with COPY-09-07, which puts the meaning of Gap and the 30-day columns on the column titles.
- What the fix could break: if COPY-09-07 is not done, the meaning of Gap is lost from the table and stays only in the paragraph above it.
- Needs database change: no
- Effort: small
- Confidence: high, the text is fixed and repeats the page

### COPY-09-09
- Category: Microcopy
- Severity: Medium
- Title: Tier and Gap explanation is long and describes an old look
- Before: "Tier is worked out from the value cliffs inside each position, so a tier of two and a tier of eleven are both normal answers, and the top player in each one is ringed. Gap is how far the value falls to the next player at the same position, which is the number that says whether waiting a round costs you anything."
- After: "Tier groups players of similar value at one position. The first player in each tier has a filled tag. Gap is the value drop to the next player at the position, so a big gap means waiting could cost you. Rank 30d and Value 30d are the changes over 30 days."
- What is wrong: The top player in a tier is no longer ringed. He has a filled tag. "Value cliffs" is jargon, and the 30-day columns are not explained here.
- Location: components/rankings/rankings-view.tsx:491-497, /rankings/{format}
- Evidence: TierCell in components/rankings-table.tsx:601 uses `ss-tag-ink`, a fill, for the first player in a tier.
- How checked: code trace only
- Proposed fix: replace the paragraph.
- What the fix could break: nothing found. No test match for the paragraph.
- Needs database change: no
- Effort: small
- Confidence: high, the class shows a filled tag

### COPY-09-10
- Category: Microcopy
- Severity: Medium
- Title: Account and board errors can show raw technical messages
- Before: the error text from the sign-in service or the database, shown unchanged
- After: "We could not update your email. Try again." / "We could not change your password. Try again." / "We could not disconnect that account. Try again." / "We could not create the board. Try again." / "We could not upload your photo. Try again."
- What is wrong: These paths pass the raw error on to the reader. It can be technical English about tables or tokens, with no next step.
- Location: app/my-beacon/account/actions.ts:24, 56, 141, 199; app/my-beacon/account/identity-manager.tsx:114; app/my-beacon/rankings/actions.ts:95; app/my-beacon/profile/avatar-uploader.tsx:122, 160
- Evidence: `return { ok: false, error: error.message }` and `error?.message ?? "Could not create the board."`
- How checked: code trace only
- Proposed fix: log the raw message on the server and return a plain sentence that matches each action. Keep the useful known cases, such as "That email is already in use", by checking the error code.
- What the fix could break: a helpful message, such as a password being too weak or already used, would be lost if every case were replaced. Map those cases first.
- Needs database change: no
- Effort: small
- Confidence: high, the raw message is returned in each place

### COPY-09-11
- Category: Microcopy
- Severity: Medium
- Title: Missing team and value show as a dash in the rankings
- Before: "-"
- After: "Free agent" for no team, "No market value" for no value
- What is wrong: A dash may be read as nothing at all by a screen reader. The site rule is that a missing value is said in words.
- Location: components/rankings-table.tsx:431, 490 (team) and 510, 684, 770 (value), /rankings/{format}
- Evidence: each place falls back to a bare "-".
- How checked: code trace only
- Proposed fix: use the words in the detail sheet and phone rows. In narrow table cells keep the dash as aria-hidden text and add the words as sr-only text.
- What the fix could break: column width if the words are shown in the table itself. "Free agent" is wrong if a team is missing for another reason, so use "No team" if that can happen.
- Needs database change: no
- Effort: small
- Confidence: medium, how often a value is missing on these rows was not checked

### COPY-09-12
- Category: Microcopy
- Severity: Low
- Title: My Beacon intro line repeats on every page and says little
- Before: "One place to run your leagues, your boards, and every tool in the system. Same clarity, by eye or by ear."
- After: "Your leagues, rankings and tools in one place."
- What is wrong: The line is in the shared layout, so it is read on every My Beacon page. The second sentence is a slogan.
- Location: app/my-beacon/layout.tsx:157, every /my-beacon page
- Evidence: the `description` prop in the layout masthead.
- How checked: code trace only
- Proposed fix: replace the string.
- What the fix could break: nothing found. layout.test.tsx does not check it.
- Needs database change: no
- Effort: small
- Confidence: high, one string in one place

### COPY-09-13
- Category: Microcopy
- Severity: Low
- Title: Dashboard card for leagues
- Before: "Sleeper leagues" with "Save your handle, sync every league, and open any one of them for the deep view."
- After: "My Sleeper Leagues" with "Save your username, sync your leagues, and open any of them."
- What is wrong: The page is called "My Sleeper Leagues". The site says both "handle" and "username", and "the deep view" is not explained.
- Location: app/my-beacon/page.tsx:56-57, /my-beacon
- Evidence: glossary item N6 gives the page name.
- How checked: code trace only
- Proposed fix: replace both strings. Use "username" at app/my-beacon/beacon-rail.tsx:88-89 too: "Your leagues sync from this username" and "Add your username to sync your leagues".
- What the fix could break: app/my-beacon/beacon-rail.test.tsx:28 checks that "Add your handle" is absent when the account could not be read. It would still pass but would no longer test anything, so update it.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-14
- Category: Microcopy
- Severity: Low
- Title: Dashboard cards for boards and drafts can be shorter
- Before: "Rank players in your own order, overall or one position at a time, with tiers when you want them." and "Cross players off by hand for a draft in a room, or on a site we do not connect to."
- After: "Rank players in your own order, overall or by position, with optional tiers." and "Track a draft by hand, in person or on a site we do not connect to."
- What is wrong: Both say a simple thing in more words than needed. "A draft in a room" is unclear.
- Location: app/my-beacon/page.tsx:63 and 70, /my-beacon
- Evidence: card body strings.
- How checked: code trace only
- Proposed fix: replace both strings.
- What the fix could break: nothing found.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-15
- Category: Microcopy
- Severity: Low
- Title: Orders are described as reviews only on the dashboard
- Before: "Every review you have bought, its receipt, and where it is right now."
- After: "Your reviews and memberships, with receipts and status."
- What is wrong: The orders page also lists memberships, so this card leaves them out. "Where it is right now" means status.
- Location: app/my-beacon/page.tsx:79, /my-beacon; the same idea is at app/my-beacon/orders/page.tsx:48, "Every review and membership you have bought, and where it is."
- Evidence: the orders page text names memberships and the card does not.
- How checked: code trace only
- Proposed fix: use the new line on the card, and "Your reviews and memberships." as the orders page helper.
- What the fix could break: nothing found. Leave the page description at orders/page.tsx:18 alone.
- Needs database change: no
- Effort: small
- Confidence: high, the two texts disagree

### COPY-09-16
- Category: Microcopy
- Severity: Low
- Title: Dashboard tool cards use vague or dramatic lines
- Before: "Read any Sleeper league in one screen, with Power Pulse on what each team should win." / "Grade a trade and see the margin, the shape, and how confident the read is." / "Market value weighed against your real need, turned into a bid range." / "What broke today, and what it does to the rosters you actually own."
- After: "See any Sleeper league on one page, with projected wins for each team." / "Grade a trade: who wins, by how much, and how sure we are." / "A bid range from market value and what your team needs." / "Today's news and what it means for your rosters."
- What is wrong: "The shape" and "the read" are house words a new reader will not know. "What broke today" can sound like an outage. The plain versions are shorter.
- Location: app/my-beacon/page.tsx:95, 108, 115, 121, /my-beacon
- Evidence: card body strings.
- How checked: code trace only
- Proposed fix: replace the four strings.
- What the fix could break: nothing found. "Projected wins" is the approved term for team figures.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-17
- Category: Microcopy
- Severity: Low
- Title: Dashboard section helpers use inside words
- Before: "The surfaces that hold something of yours." / "Every one of these follows the format and source in your rail." / "None of these are live yet. They will appear here as they ship."
- After: "Your leagues, rankings and drafts." / "These use your saved format and source." / "None of these are live yet."
- What is wrong: "Surfaces", "rail" and "ship" are builder words. A screen reader user has no reason to know what "your rail" is.
- Location: app/my-beacon/page.tsx:154, 167, 179, /my-beacon
- Evidence: Panel helper strings.
- How checked: code trace only
- Proposed fix: replace the three strings.
- What the fix could break: nothing found. League pages use the league's own format, so do not write "every tool".
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-18
- Category: Microcopy
- Severity: Low
- Title: Dashboard links for games and guides, and the sign-out line
- Before: "Decode the profile, name the player. Built on the same data as the board." / "The glossary, and a draft guide that rebuilds itself all preseason." / "Done for the day? End your session."
- After: "Name the player from his profile." / "Fantasy terms, and a draft guide updated through the preseason." / remove the sign-out line
- What is wrong: The first two describe how things are built. The last one sits next to a Sign out button that already says it.
- Location: app/my-beacon/page.tsx:198, 204, 215, /my-beacon
- Evidence: card body strings and the text beside the Sign out button.
- How checked: code trace only
- Proposed fix: replace two strings and remove the third.
- What the fix could break: the layout of the sign-out row when its text is gone.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-19
- Category: Microcopy
- Severity: Low
- Title: Side panel helper about format and source
- Before: "Format and source are your saved preferences. Change them from the header."
- After: "Change your format and source in the header."
- What is wrong: The first sentence repeats what the values below already show. The panel is read on every My Beacon page.
- Location: app/my-beacon/beacon-rail.tsx:45, every /my-beacon page
- Evidence: the helper prop of the panel.
- How checked: code trace only
- Proposed fix: replace the string. The row label "Boards" with the hint "Custom boards" (lines 60-62) can become the label "Rankings boards" with no hint.
- What the fix could break: nothing found. beacon-rail.test.tsx does not check these strings.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-20
- Category: Microcopy
- Severity: Low
- Title: Bookmarks page describes the button by position and explains the bar twice
- Before: "Press the bookmark button at the right of the breadcrumb bar on any page and it lands here. On a wide screen they sit in a bar under the header; on a phone they open from the bookmark button in the header. You can keep {MAX_BOOKMARKS}."
- After: "Save any page with the bookmark button after its breadcrumb trail. You can keep {MAX_BOOKMARKS}."
- What is wrong: "At the right of" does not help someone using a screen reader. The second sentence is explained again by the bar switch lower on the same page.
- Location: app/my-beacon/bookmarks/page.tsx:48-51, /my-beacon/bookmarks
- Evidence: bookmarks-manager.tsx:112-114 repeats the bar explanation.
- How checked: code trace only
- Proposed fix: replace the paragraph.
- What the fix could break: nothing found. Keep the wording the same as the fix for the bookmark panel in COPY-01.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-21
- Category: Microcopy
- Severity: Low
- Title: Bookmark bar switch has a long description
- Before: "When this is on, your bookmarks sit in a bar under the header on a wide screen. Turning it off hides the bar and keeps every bookmark: the bookmark button in the header opens the same list at any width."
- After: "Shows your bookmarks under the header on wide screens. If you turn it off, they stay saved and open from Bookmarks in the header."
- What is wrong: The text explains the switch state twice. The shorter version keeps the two facts that matter.
- Location: app/my-beacon/bookmarks/bookmarks-manager.tsx:112-114, /my-beacon/bookmarks
- Evidence: the description beside the switch.
- How checked: code trace only
- Proposed fix: replace the text. The bar's own hide button can also change from "Hide the bookmark bar. Your bookmarks stay saved." to "Hide the bookmark bar" (components/bookmarks/bookmark-bar.tsx:234).
- What the fix could break: nothing found.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-22
- Category: Microcopy
- Severity: Low
- Title: Empty bookmarks message and link help can be shorter
- Before: "Go to a page you use often, a league, a draft, a player, and press the bookmark button at the right-hand end of the breadcrumb bar. You can also add one by hand below." and "Paste an FF Beacon link, or type the part after the domain, like /tools/faab. Links to other sites are not accepted."
- After: "Press the bookmark button after any page's breadcrumb trail, or add a page below." and "Paste an FF Beacon link or a path like /tools/faab. Other sites are not accepted."
- What is wrong: The empty message again finds the button by position, and lists examples that are not needed. "The part after the domain" is technical, and the example already shows it.
- Location: app/my-beacon/bookmarks/bookmarks-manager.tsx:162-164 and 357-358, /my-beacon/bookmarks
- Evidence: the empty state and the field hint.
- How checked: code trace only
- Proposed fix: replace both strings.
- What the fix could break: nothing found.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-23
- Category: Microcopy
- Severity: Low
- Title: Remove-bookmark question is wordy in three places
- Before: "\"{name}\" comes off your bookmarks. The page itself is untouched, and you can save it again any time."
- After: "You can save \"{name}\" again any time."
- What is wrong: The dialog title already asks about removing the bookmark. Nobody expects the page itself to be deleted.
- Location: app/my-beacon/bookmarks/bookmarks-manager.tsx:300; components/bookmarks/bookmark-bar.tsx:293; components/bookmarks/bookmarks-launcher.tsx:290
- Evidence: the same sentence in three dialogs.
- How checked: code trace only
- Proposed fix: replace all three together so they stay the same.
- What the fix could break: nothing found.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-24
- Category: Microcopy
- Severity: Low
- Title: Bookmark server errors give no next step or read oddly
- Before: "Could not find that bookmark." / "Removed, but the order could not be tidied up. Reload to see it." / "Could not save that bookmark. Please try again." / "That is not a direction."
- After: "We could not find that bookmark. Reload the page." / "Bookmark removed. Reload the page to see the new order." / "We could not save that bookmark. Try again." / "We could not move that bookmark. Try again."
- What is wrong: The first gives no next step. The second is vague about what to do. The last makes no sense to a reader. The agreed pattern is "We could not", then "Try again."
- Location: app/actions/bookmarks.ts:172, 187, 201, 204, 220, 230, 233, 242, 262, 265, 270, 284, 297, 311
- Evidence: error strings returned by the actions.
- How checked: code trace only
- Proposed fix: apply the pattern to every string on those lines.
- What the fix could break: nothing found. No test matches these strings.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-25
- Category: Microcopy
- Severity: Low
- Title: My Rankings intro and empty message say the same thing
- Before: "Build an overall board ranking every active player, or position specific boards, or both. Drag players around or use the move buttons, and draw tier lines whenever you want them. Or skip the dragging and build your rankings by comparing players two at a time." and "Pick \"Overall\" to rank everyone, or choose a single position to focus on one spot. The quickest way to fill one is the custom rankings builder, which asks you about two players at a time."
- After: "Rank every player or one position, with optional tiers." and "Create a board, or use Beacon Ranker, which asks you about two players at a time."
- What is wrong: A new reader meets the same advice twice on one page. The tool has two descriptions here and neither is its name, Beacon Ranker.
- Location: app/my-beacon/rankings/page.tsx:75-85 and 111-120, /my-beacon/rankings
- Evidence: both paragraphs link to the same tool.
- How checked: code trace only
- Proposed fix: replace both. Keep a Beacon Ranker link in the intro for people who already have boards: "Or build one with Beacon Ranker."
- What the fix could break: the link text changes. Nothing found in tests.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-26
- Category: Microcopy
- Severity: Low
- Title: Create a board form
- Before: "Name it, pick what it covers, then add and order players." / "Covers" / "My dynasty SF board"
- After: remove the first line / "Players" / "My dynasty superflex board"
- What is wrong: The helper repeats the fields below it. "Covers" is an unusual field label. "SF" is not explained.
- Location: app/my-beacon/rankings/create-board-form.tsx:70, 90, 83, /my-beacon/rankings
- Evidence: helper, label and placeholder strings.
- How checked: code trace only
- Proposed fix: replace the strings.
- What the fix could break: any test or script that finds the field by the label "Covers". None was found in the test files searched.
- Needs database change: no
- Effort: small
- Confidence: medium, "Players" is a judgment call over "Covers"

### COPY-09-27
- Category: Microcopy
- Severity: Low
- Title: Position filter notes on a board are long
- Before: "Showing your {N} ranked {position} of {T} players, in board order. Reordering, tier lines and removing are off here. Choose All to edit the board." and "Each player shows their overall rank and their rank at their position. Pick a position to see just that list."
- After: "Showing {N} {position} of {T} players. Choose All to reorder, remove or change tier lines." and "Choose a position to see only those players."
- What is wrong: The first note names what is off, then says where to turn it on. One sentence can do both.
- Location: app/my-beacon/rankings/[boardId]/position-filter-bar.tsx:94-95, /my-beacon/rankings/{board}
- Evidence: the two notes under the filter.
- How checked: code trace only
- Proposed fix: replace both strings.
- What the fix could break: nothing found. If the note is a live announcement, it also becomes quicker to hear.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-28
- Category: Microcopy
- Severity: Low
- Title: Tier lines are also called tier breaks and bands
- Before: "Add tier break after rank" / "A tier line sits after a rank. It stays at that rank when players move past it." / "Turn on tiers to draw lines that split the board into bands."
- After: "Add tier line after rank" / "A tier line stays at its rank when players move past it." / "Turn on tiers to split the board with lines."
- What is wrong: One thing has three names. The rest of the editor says "tier line".
- Location: app/my-beacon/rankings/[boardId]/tier-break-controls.tsx:64 and board-editor.tsx:802-803; also "Could not read your tier breaks." at app/my-beacon/rankings/actions.ts:172
- Evidence: label and helper strings.
- How checked: code trace only
- Proposed fix: say "tier line" in each visible string. Do not rename code or database fields.
- What the fix could break: nothing found.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-29
- Category: Microcopy
- Severity: Low
- Title: Board save error and empty board message
- Before: "Save failed, retrying on next change" and "No players on this board yet. Build it by comparing, import our rankings, or search above to add your first one."
- After: "Not saved. We will try again on your next change." and "No players yet. Compare players, import our rankings, or search above to add one."
- What is wrong: "Retrying on next change" can sound as if a retry is running now, when it waits for the reader. The empty message can be shorter.
- Location: app/my-beacon/rankings/[boardId]/board-editor.tsx:739 and 612-613, /my-beacon/rankings/{board}
- Evidence: the save status text map and the empty state.
- How checked: code trace only
- Proposed fix: replace both strings.
- What the fix could break: nothing found.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-30
- Category: Microcopy
- Severity: Low
- Title: Import rankings panel is wordy and warns about replacing twice
- Before: "Import our current {scope} rankings as a starting point, then reorder and customize. The board remembers the format you pick. Your site-wide source and format do not change." and "Importing rankings will replace the {N} players currently on this board, including any custom order and tier lines. This cannot be undone."
- After: "Start from our {scope} rankings, then reorder them. The format you pick is for this board only." and "This replaces the {N} players on this board, their order and your tier lines. This cannot be undone."
- What is wrong: Three sentences explain one choice. The replace warning is long for a dialog that is read aloud in full.
- Location: app/my-beacon/rankings/[boardId]/import-from-rankings.tsx:183-185, 242-245 and 268-273, /my-beacon/rankings/{board}
- Evidence: panel helper, inline warning and dialog body.
- How checked: code trace only
- Proposed fix: replace the strings and keep the "cannot be undone" warning in the dialog. Also shorten lines 98-99 to "No source ranks defensive players yet, so there is nothing to import. Compare players or add them by hand."
- What the fix could break: nothing found.
- Needs database change: no
- Effort: small
- Confidence: high, meaning is kept

### COPY-09-31
- Category: Microcopy
- Severity: Low
- Title: Community rankings note on a board
- Before: "{N} more players and this board counts toward the community rankings." and "Boards are merged anonymously; no single board is ever shown."
- After: "Add {N} more players to count toward the community rankings." and "Boards are combined anonymously. No single board is shown."
- What is wrong: The first line hides what the reader has to do. The second uses a semicolon and "merged", a technical word.
- Location: app/my-beacon/rankings/[boardId]/community-panel.tsx:71-75 and 107, /my-beacon/rankings/{board}
- Evidence: the eligibility line and the privacy line.
- How checked: code trace only
- Proposed fix: replace both strings and handle "1 more player".
- What the fix could break: nothing found. The privacy promise is kept.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-32
- Category: Microcopy
- Severity: Low
- Title: My Rankings errors do not follow the error pattern
- Before: "Could not save your changes. Please try again." / "Could not read your board changes." / "Could not read the imported rankings." / "That is not a valid board scope." / "Import failed. Please try again."
- After: "We could not save your changes. Try again." / "We could not read your changes. Reload the page and try again." / "We could not read the imported rankings. Try again." / "Choose which players to rank." / "We could not import the rankings. Try again."
- What is wrong: Some have no next step, and "scope" is a code word.
- Location: app/my-beacon/rankings/actions.ts:82, 120, 160, 166, 169, 182, 196, 203, 287, 339, 347, 350, 361, 373, 389, 401; app/my-beacon/rankings/[boardId]/import-from-rankings.tsx:127, 161
- Evidence: returned error strings.
- How checked: code trace only
- Proposed fix: apply the pattern to each line. Warn that a reload loses unsaved changes if that is the case.
- What the fix could break: nothing found. No test matches these strings.
- Needs database change: no
- Effort: small
- Confidence: medium, whether a reload loses unsaved changes was not traced

### COPY-09-33
- Category: Microcopy
- Severity: Low
- Title: "Positional rank" should be "position rank"
- Before: "positional rank"
- After: "position rank"
- What is wrong: The glossary term is "position rank", and the tables say "Pos rank".
- Location: lib/ranking-boards/beacon-comparison.ts:135 (used in the notes at 138, 142 and 144), /my-beacon/rankings/{board}
- Evidence: the word is inserted into the comparison note.
- How checked: code trace only
- Proposed fix: change the word in that visible string only.
- What the fix could break: lib/ranking-boards/compare.test.ts:28 has the phrase only in a test title, so nothing breaks.
- Needs database change: no
- Effort: small
- Confidence: high, glossary item T13 covers it

### COPY-09-34
- Category: Microcopy
- Severity: Low
- Title: Phone sort buttons and small rank labels on the rankings
- Before: "Pos #" / "Val 30d" / "OVR {n}" / "RB#5"
- After: "Pos rank" / "Value 30d" / "Overall {n}" / "RB5"
- What is wrong: The phone buttons use different short forms from the table. "#" may be read as "number" or "hash". "OVR" is not explained.
- Location: components/rankings-table.tsx:140, 147, 150 (sort buttons), 389, 731, /rankings/{format}
- Evidence: the `short` values in buildMobileSortOptions and the row text.
- How checked: code trace only
- Proposed fix: change the strings. The sort button aria-label at line 273 can also drop to "{label}, sorted ascending, press to reverse", using the full terms from COPY-09-07.
- What the fix could break: the buttons get slightly wider at 360 pixels, so check that the row still wraps. No test match.
- Needs database change: no
- Effort: small
- Confidence: high for wording, the narrow layout was not viewed

### COPY-09-35
- Category: Microcopy
- Severity: Low
- Title: Helper lines around the rankings table
- Before: "{N} players in {format}, sorted by current market value. Click any column header to re-sort, or open a player's row for the full breakdown." / "Answered from the rows above, so these move when the board moves." / "Heads up: No {source} data available for {format}. Showing {other} data instead."
- After: "{N} players in {format}, sorted by value. Choose a column title to re-sort, or open a player for details." / "Answered from the rankings above." / "{source} has no data for {format}, so this shows {other}."
- What is wrong: They are longer than needed. "Click" and "heads up" are avoided elsewhere.
- Location: components/rankings/rankings-view.tsx:486-488, 522, 359-362, /rankings/{format}
- Evidence: helper strings.
- How checked: code trace only
- Proposed fix: replace the strings.
- What the fix could break: nothing found. Leave the answers themselves alone, they may carry search value.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-36
- Category: Microcopy
- Severity: Low
- Title: Closing box and format hint on the rankings page
- Before: "You're already part of the crew, so we'll skip the invite. Carry these rankings into the rest of the free FF Beacon toolkit for trades, waivers, and drafts." and "Play a different format? Redraft, dynasty, superflex, and TE premium are all ranked already, updated daily. To switch, tap the menu button at the top left of the header, then choose a Format near the bottom of the menu."
- After: "Use these rankings in the trade, waiver and draft tools." and "Play a different format? Open the menu and choose a Format."
- What is wrong: The first line starts by saying what the site is not doing. The second finds the button by its place on screen, which does not help a screen reader user.
- Location: components/rankings/rankings-view.tsx:547 and 729-737, /rankings/{format}
- Evidence: the member text and the phone hint. The wide-screen hint can be "Open Values in the header and choose a League format."
- How checked: code trace only
- Proposed fix: replace the strings and keep the separate phone and wide-screen versions. Also change "View Rankings" and "Free Tools" (lines 383, 388) to "View rankings" and "Free tools".
- What the fix could break: the format names in the hint may help search. If so, keep that sentence and change only the directions.
- Needs database change: no
- Effort: small
- Confidence: medium, the search value of the hint is not known

### COPY-09-37
- Category: Microcopy
- Severity: Low
- Title: Market movers notes are hard to follow
- Before: "The deepest part of the board is left out, where a four-point week reads as twelve percent." / "Usually a single piece of news, and it reverses about as often as it holds." / "The direction rather than the headline. This is the window to trust when you are deciding whether to buy."
- After: "Low-value players are left out, because small changes look large." / "Often one piece of news, and it may not last." / "A longer trend. Better for deciding whether to buy."
- What is wrong: The reader has to work out what each line means. The second also states a frequency with no source beside it.
- Location: components/rankings/market-movers.tsx:158-159, 172, 181, /rankings/{format}
- Evidence: helper strings. Line 171 is a similar note.
- How checked: code trace only
- Proposed fix: replace the strings.
- What the fix could break: nothing found.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-38
- Category: Microcopy
- Severity: Low
- Title: "Steepest cliff" is jargon
- Before: "Steepest cliff" and "of {N} with a full 30 days"
- After: "Biggest tier drop" and "of {N} players with 30 days of data"
- What is wrong: "Cliff" means a big value drop between tiers, but the tile does not say so. The second line does not say 30 days of what.
- Location: components/rankings/board-pulse-panel.tsx:113 and 62, /rankings/{format}
- Evidence: tile label and detail.
- How checked: code trace only
- Proposed fix: replace both strings.
- What the fix could break: nothing found. The phrase in lib/rankings/insights.test.ts:248 is a test title only.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-39
- Category: Microcopy
- Severity: Low
- Title: Community rankings: "Strength" is only explained in hidden text
- Before: "Strength" with the caption "Rank, movement since the last rebuild, player, team, how many boards ranked him, and strength, the fitted score behind the order."
- After: keep "Strength", add the visible line "Strength is the score that sets the order.", and use the caption "Community rankings in order, best first."
- What is wrong: A sighted reader never learns what Strength means. The hidden caption lists every column and says "fitted score", a statistics term.
- Location: app/rankings/community/page.tsx:435-436 and 454, /rankings/community
- Evidence: the explanation is only in the table caption.
- How checked: code trace only
- Proposed fix: add the line above the table and shorten the caption. "Movement" can keep its meaning with sr-only ", since the last update".
- What the fix could break: nothing found. No test match.
- Needs database change: no
- Effort: small
- Confidence: high, no visible explanation was found in the page code

### COPY-09-40
- Category: Microcopy
- Severity: Low
- Title: Community rankings waiting and error messages
- Before: "Boards from {X} of the {N} people needed so far ({B} boards counted). The community board for this format appears once {N} different people each have a board that counts, and until then no players are listed here." and "Nobody has ranked these groups against each other yet, so they are shown separately rather than in one invented order."
- After: "{X} of the {N} people needed so far ({B} boards counted). Rankings appear here once {N} people each have a board that counts." and "Nobody has ranked these groups against each other yet, so they are shown separately."
- What is wrong: Both give the reason and then say it again.
- Location: app/rankings/community/page.tsx:381-384 and 233-234, /rankings/community
- Evidence: the empty state and the group note.
- How checked: code trace only
- Proposed fix: replace both. At line 239 use "We could not load the community rankings for {format}. Try again in a minute."
- What the fix could break: nothing found.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-41
- Category: Microcopy
- Severity: Low
- Title: Defender rankings: "Projected" does not say what is projected
- Before: "Projected" / "No value source prices a defender, so there is no trade value column here; the board is projected points and last season's record." / "The rankings could not be loaded just now."
- After: "Projected" with sr-only " points, rest of season" / "No source prices defenders, so there are no trade values here." / "We could not load the rankings. Try again in a few minutes."
- What is wrong: The column title leaves out points and the time span. The note is long, and the error should follow the shared pattern.
- Location: app/rankings/idp/page.tsx:138, 338-339, 324, /rankings/idp
- Evidence: column header and helper strings.
- How checked: code trace only
- Proposed fix: replace the strings, and say "Projected points for the rest of the season" in the visible line above the table.
- What the fix could break: nothing found. No test match for "no trade value column".
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-42
- Category: Microcopy
- Severity: Low
- Title: Profile page says "avatar" and "photo" for one thing
- Before: "Could not remove avatar." / "Replacing removes your old one." / "Shown publicly. This updates the display name on your account." / "{n}/{max} characters."
- After: "We could not remove your photo. Try again." / remove / "Shown publicly." / "{n} of {max} characters"
- What is wrong: The panel title says photo and the messages say avatar. The slash in the counter reads badly aloud. The other lines state the obvious.
- Location: app/my-beacon/profile/avatar-uploader.tsx:116, 154, 160, 171, 175, 181, 183, 192, 207; app/my-beacon/profile/profile-form.tsx:98, 115, /my-beacon/profile
- Evidence: mixed words in one component.
- How checked: code trace only
- Proposed fix: say "photo" in every visible and spoken string. The page intro at profile/page.tsx:66-67 can be "Your name, photo, bio and Sleeper account."
- What the fix could break: nothing found. profile/page.test.tsx does not check these strings.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-43
- Category: Microcopy
- Severity: Low
- Title: Account section descriptions can be shorter
- Before: "Link Google or Discord so you can sign in with one click from any device. You can disconnect any provider, as long as you have at least one other way to sign in." and "This is the address we use for confirmations, magic links, and password resets."
- After: "Link Google or Discord to sign in with them. Keep at least one way to sign in." and "We send sign-in links and password resets here."
- What is wrong: "Provider" and "magic links" are technical. The sign-in page calls it a sign-in link.
- Location: app/my-beacon/account/page.tsx:113 and 141; identity-manager.tsx:184, /my-beacon/account
- Evidence: panel descriptions.
- How checked: code trace only
- Proposed fix: replace the strings, and say "Sign-in links, password sign-in and password resets." at identity-manager.tsx:184.
- What the fix could break: nothing found. Order and membership emails also use this address, so do not write "only".
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-44
- Category: Microcopy
- Severity: Low
- Title: Only-sign-in-method and email sign-in messages
- Before: "Can't disconnect your only sign-in method. Set a password first or link another provider." / "Not set up. Add a password below to enable email sign-in as a backup." / "Account has no email on file; can't verify password."
- After: "This is your only way to sign in. Set a password or link another account first." / "Not set up. Add a password below to sign in by email." / "Your account has no email address, so we cannot check your password. Contact us."
- What is wrong: The last message gives no next step. The others use technical words.
- Location: app/my-beacon/account/identity-manager.tsx:131 and 190; actions.ts:194 and 120, /my-beacon/account
- Evidence: error and status strings.
- How checked: code trace only
- Proposed fix: replace the strings. Keep identity-manager.tsx:131 and actions.ts:194 the same.
- What the fix could break: nothing found. No test match.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-45
- Category: Microcopy
- Severity: Low
- Title: Change email messages
- Before: "Changing your email sends a confirmation link to both the old and new addresses. The change only takes effect once both are confirmed." and "Confirmation sent to {email} and your current address. Click both links to finish the switch."
- After: "We email a link to your old and new addresses. Your email changes after you open both." and "We sent a link to {email} and to your current address. Open both to finish."
- What is wrong: The text is longer than needed and uses "Click".
- Location: app/my-beacon/account/email-form.tsx:67-68 and 98-99, /my-beacon/account
- Evidence: the field hint and the success message.
- How checked: code trace only
- Proposed fix: replace both strings.
- What the fix could break: nothing found. No test match. Both versions assume Supabase asks both addresses to confirm.
- Needs database change: no
- Effort: small
- Confidence: medium, the Supabase setting was not checked

### COPY-09-46
- Category: Microcopy
- Severity: Low
- Title: Session count, empty text and button name
- Before: "No active sessions visible. (You may need to sign in again on this device.)" / "Across {N} browsers / devices." / aria-label "Sign out all other sessions besides this device"
- After: "We could not list your sessions. Sign in again to see them." / "On {N} browsers or devices." / remove the aria-label
- What is wrong: The reader is signed in, so an empty list is a failed read and not "no sessions". The slash reads badly aloud. The button's spoken name does not contain its visible words, "Sign out other sessions", so voice control may miss it.
- Location: app/my-beacon/account/page.tsx:159 and 212; sessions-list.tsx:115, /my-beacon/account
- Evidence: the aria-label at sessions-list.tsx:115 and the visible text at line 119.
- How checked: code trace only
- Proposed fix: replace two strings and delete the aria-label. The status text is already tied to the button.
- What the fix could break: nothing found.
- Needs database change: no
- Effort: small
- Confidence: high, both button strings are in the code

### COPY-09-47
- Category: Microcopy
- Severity: Low
- Title: Sleeper leagues page helper and quick links
- Before: "Every league in one place. Click a name to open its deep view, and use the quick links below to look across all of them at once." / "Analyze a completed trade in the Signal Check Trade Calculator" / "Use the public League Pulse tool"
- After: "Open a league by name, or use the quick links to see them all together." / "Grade a completed trade in Signal Check" / "Look up any league in League Pulse"
- What is wrong: "Click" and "deep view" are avoided elsewhere, and "public" does not say what the link is for.
- Location: app/my-beacon/sleeper-leagues/page.tsx:188-189, 204, 197, /my-beacon/sleeper-leagues
- Evidence: helper and link strings.
- How checked: code trace only
- Proposed fix: replace the strings. Leave line 246 alone, it is pinned by page.test.tsx:316.
- What the fix could break: nothing found for these three.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-48
- Category: Microcopy
- Severity: Low
- Title: Empty orders message
- Before: "No orders yet. A Personal Team Review starts from any team's Game Plan in League Pulse, and a Trade Review from any result in the trade calculator."
- After: "No orders yet. Order a team review from a team's Game Plan, or a trade review from a Signal Check result."
- What is wrong: "Starts from" does not say that the reader orders it there. The tool's name is Signal Check.
- Location: app/my-beacon/orders/page.tsx:54-55, /my-beacon/orders
- Evidence: the empty state text.
- How checked: code trace only
- Proposed fix: replace the string and keep any links in it.
- What the fix could break: nothing found. No test match.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-49
- Category: Microcopy
- Severity: Low
- Title: Order page small text
- Before: "See your membership as it stands today" and "As Signal Check priced it when you ran it. The review is written about this exact deal."
- After: "See your membership" and "The trade as Signal Check graded it when you ran it."
- What is wrong: Both carry words that add nothing. The order page is already about this one trade.
- Location: components/commerce/order-sheet.tsx:392 and 469, /my-beacon/orders/{order}
- Evidence: link text and panel helper.
- How checked: code trace only
- Proposed fix: replace both. Leave the renewal text at line 64 alone, order-sheet.test.tsx:126 pins it.
- What the fix could break: nothing found for these two.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-50
- Category: Microcopy
- Severity: Low
- Title: Payment choices at checkout
- Before: "Pays on Stripe's secure page. Your order is confirmed the moment it goes through." / "You send the amount to {PayPal or Venmo name} with your order number in the note. We confirm it by hand, usually within a day." / "No payment method is switched on right now. Check back shortly."
- After: "Pay on Stripe's secure page. Your order is confirmed right away." / "Send the amount to {name} with your order number in the note. We usually confirm within a day." / "Payments are off right now. Check back later."
- What is wrong: Each choice is read aloud in full while the reader moves through the options, so short text helps. "Pays on" is not a full sentence.
- Location: components/commerce/checkout-parts.tsx:28, 32, 36, 42, the review checkout
- Evidence: the body text of each payment method.
- How checked: code trace only
- Proposed fix: replace the strings. A bank payment can take days to clear, so if Stripe offers one here, use "Card orders are confirmed right away."
- What the fix could break: nothing found. No test match for these strings.
- Needs database change: no
- Effort: small
- Confidence: medium, whether bank payment is offered here was not checked

### COPY-09-51
- Category: Microcopy
- Severity: Low
- Title: Pay panel wording
- Before: "Transaction id or the name on your {PayPal or Venmo} account" / "Optional, and it helps us find the payment faster." / "Paying by card or bank is switched off at the moment."
- After: "Transaction ID or your {PayPal or Venmo} name" / "Optional. Helps us find your payment." / "Card and bank payments are off right now."
- What is wrong: The label is long for one field, and "id" should be "ID".
- Location: components/commerce/pay-panel.tsx:252, 255, 173, /my-beacon/orders/{order}
- Evidence: field label, hint and notice.
- How checked: code trace only
- Proposed fix: replace the strings. Similar errors say "That payment method is switched off at the moment. Pick another." at app/actions/commerce.ts:137, 581, 667 and app/actions/membership.ts:132, and could be "That payment method is off right now. Choose another."
- What the fix could break: nothing found. No test match for these strings.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-52
- Category: Microcopy
- Severity: Low
- Title: Trade review notes hint
- Before: "Your Sleeper username and league name if you want the trade read against your roster, plus anything about your situation. Leave it blank and we review the trade on its own."
- After: "Add your Sleeper username and league name to have the trade checked against your roster. Leave it blank and we review the trade on its own."
- What is wrong: The first sentence has no verb telling the reader what to do. "Your situation" is vague.
- Location: lib/commerce/intake.ts:40, the trade review checkout
- Evidence: the hint of the notes field.
- How checked: code trace only
- Proposed fix: replace the hint. The team hint at line 27 can be "Trades, players, or anything else you want an answer on".
- What the fix could break: nothing found.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-53
- Category: Microcopy
- Severity: Low
- Title: Waiting message after buying a membership
- Before: "We do not have the confirmation yet. It usually takes less than a minute, so refresh this page in a moment. A bank payment can take a few business days, and we email you when it clears."
- After: "We are waiting for confirmation, usually under a minute. Refresh this page soon. A bank payment can take a few business days, and we will email you when it clears."
- What is wrong: "We do not have the confirmation yet" can sound like a problem right after paying. "Waiting" says what is happening.
- Location: components/membership/member-welcome.tsx:230, the page after a membership checkout
- Evidence: the waiting state text.
- How checked: code trace only
- Proposed fix: replace the string.
- What the fix could break: nothing found. No test match for "refresh this page in a moment".
- Needs database change: no
- Effort: small
- Confidence: high, meaning is kept

### COPY-09-54
- Category: Microcopy
- Severity: Low
- Title: Review code error
- Before: "The review code could not be loaded. Refresh the page to try again."
- After: "We could not load your review code. Refresh the page."
- What is wrong: The text is in the passive and does not follow the shared error pattern.
- Location: components/membership/member-reviews-panel.tsx:38 (/my-beacon/membership) and components/commerce/included-review-state.tsx:66 (/my-beacon/orders/{order})
- Evidence: the same string in two files.
- How checked: code trace only
- Proposed fix: replace both.
- What the fix could break: components/commerce/order-sheet.test.tsx:112 looks for "could not be loaded" and must be updated at the same time.
- Needs database change: no
- Effort: small
- Confidence: high, the test match was found

### COPY-09-55
- Category: Microcopy
- Severity: Low
- Title: Donate form lines not covered in COPY-01
- Before: "Card, Apple Pay, Google Pay and Link, on Stripe's own secure page. Your card details never touch this site, and we email you a receipt afterwards." / "Anything from {min} to {max}. Cents are fine." / ", opens a box to type your own amount"
- After: "Card, Apple Pay, Google Pay or Link, on Stripe's secure page. We never see your card details, and we email you a receipt." / "{min} to {max}." / ", type your own amount"
- What is wrong: Each says a little more than needed next to the button or field it describes.
- Location: components/donate/donate-form.tsx:383-385, 328, 273, /donate and the Donate panel
- Evidence: helper, hint and sr-only strings.
- How checked: code trace only
- Proposed fix: replace the strings. The helper at app/donate/page.tsx:50, "Card, Apple Pay, Google Pay, PayPal or Venmo. Pick an amount and go.", repeats the form and can be removed.
- What the fix could break: if a whole-dollar limit is assumed from "{min} to {max}", someone may not try cents. Keep "Cents are fine." if that is a common question.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-09-56
- Category: Microcopy
- Severity: Low
- Title: Refund line on the thank-you page, and the news page name
- Before: "Donations are a gift rather than a purchase, so they are final and are not refunded. If something looks wrong, a duplicate charge or an amount you did not mean to send, get in touch and we will sort it out." and "Read the Beacon Brief"
- After: "Donations are gifts and are not refunded. If you were charged twice or sent the wrong amount, email us and we will sort it out." and "Read The Beacon Brief"
- What is wrong: The refund line is long and hides the useful part. The name is "The Beacon Brief".
- Location: app/donate/thanks/page.tsx:163-166 and 200, /donate/thanks; also "the Beacon Brief" at app/donate/page.tsx:75
- Evidence: the paid state text and the link.
- How checked: code trace only
- Proposed fix: replace the strings and use the CONTACT element for "email us".
- What the fix could break: nothing found. Check the refund wording against the Terms page before changing it.
- Needs database change: no
- Effort: small
- Confidence: high, meaning is kept

### COPY-09-57
- Category: Microcopy
- Severity: Suggestion
- Title: Busy buttons use three dots in some places and none in others
- Before: "Saving..." / "Creating..." / "Working..." / "Signing out..." / "Sending confirmation..." / "Placing your order..."
- After: "Saving" / "Creating" / "Working" / "Signing out" / "Sending" / "Placing your order"
- What is wrong: The code field at checkout says "Checking" with no dots, and the glossary prefers that. Some screen readers may read the dots aloud.
- Location: app/my-beacon/profile/profile-form.tsx:126; avatar-uploader.tsx:224; app/my-beacon/rankings/create-board-form.tsx:112; app/my-beacon/account/sessions-list.tsx:119 and email-form.tsx:78; components/commerce/checkout-parts.tsx:231
- Evidence: button text while pending. components/membership/checkout-code-field.tsx uses "Checking".
- How checked: code trace only
- Proposed fix: remove the dots in one pass.
- What the fix could break: a test that looks for the dotted text. Search for each string before changing it.
- Needs database change: no
- Effort: small
- Confidence: medium, this is a style choice

Flagged for SEO

These are headings, page titles or search descriptions. They were not changed.
- app/my-beacon/profile/page.tsx:12 title "Edit Profile" and :63 heading "Make it yours." (glossary name is "Profile")
- app/my-beacon/account/page.tsx:13 title "Account Settings" and :230 "Account at a glance." (glossary name is "Account")
- app/my-beacon/bookmarks/page.tsx:45 heading "The pages you keep coming back to."
- app/my-beacon/rankings/page.tsx:16 title and :72 heading
- app/my-beacon/orders/page.tsx:18 description
- app/my-beacon/layout.tsx:156 heading
- components/rankings/rankings-view.tsx:413 "Every ranked player, in one sortable view.", :519 "What this board is telling you." and :543
- app/rankings/page.tsx:115, 135 (only the wrong "seven-day" words, see COPY-09-05), 179 and 293
- app/rankings/community/page.tsx:194 and app/rankings/idp/page.tsx:269
- components/membership/plus-page-view.tsx:28, 60, 85, 98, 107 and plus-page-plans.tsx:14
- app/donate/page.tsx:42, 49, 58, 85 and app/donate/thanks/page.tsx:103-108
- components/membership/checkout-form.tsx:345

Left alone, possibly content

- components/membership/plus-page-view.tsx:32, 63-64, 78, 89-90, the Beacon Plus sales text
- app/rankings/page.tsx:182-183 and 295-330, the format explainer
- Question and answer text on the rankings and defender rankings pages
- app/donate/page.tsx:59-82, what a donation pays for, and :86-123, the fine print, apart from COPY-09-03
- components/membership/checkout-copy.ts:74-230, renewal, billing and consent sentences. They are payment terms, and many are pinned by checkout-copy.test.ts
- components/sleeper-handle/save-rules-copy.ts:71-81, the disconnect warning. It is long, but each sentence is a consequence, and lib/sleeper-handle/limit.test.ts pins most of it

Not checked

- No page was opened and no screen reader was used. Layout effects of longer or shorter labels are not confirmed.
- Text held in the database, such as format and source names, product names, features and prices.
- Draft Tracker and Beacon Ranker screens, apart from a search for error text.
- Not read, or read only in part: app/my-beacon/membership/page.tsx, components/membership/member-state.ts, tier-card, the monthly, plan and summary checkout fields, coupon-field, trade-review-checkout-form, intake-update-form, order-timeline, order-progress, app/plus/checkout, app/plus/example, lib/membership/plus-page.ts and copy.ts, save-handle-form, and the bookmark rename dialog and row menu.
- Whether changing a password signs out other devices, as app/my-beacon/account/page.tsx:129 says ("Updating it signs out all other sessions for safety."). changePassword does not ask for that itself, and what Supabase does was not checked.
- Whether "Nothing is stored on this site" at components/donate/donate-form.tsx:225 is true. A donation webhook sends receipts, and what it stores was not traced.
- The line "If you completed one, it still went through." at app/donate/thanks/page.tsx:122, which is shown when the payment could not be read.
- Admin pages were left out.
- Tests were searched for the most distinctive phrases, not for every string. Search again before each change.
