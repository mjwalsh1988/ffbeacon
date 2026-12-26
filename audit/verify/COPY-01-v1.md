Verification of audit/findings-raw/COPY-01.md, verifier 1. Checked by reading the code and searching callers and tests. Test names below are pins that must change with the text.

### COPY-01-01
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: app/login/login-form.tsx:548 is `Check<span ...>{status.email}</span> for a`, with no space and no {" "}. The two messages below it use {" "} before the span. The text runs together when shown and when read.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-01-02
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes, but the cause is also in app/api/search/route.ts
- Reason: components/site-search.tsx:142-146 empties both lists on a failure and never reads res.ok, so line 376 says "No matches". The status line (line 271) then says "0 results". The route hides more failures: a failed player query is caught and returned as an empty list, and a failed article query is only logged, both with a 200 answer.
- Fix check: safe with this change: the client fix alone misses database failures. The route must also report them (for example a failed flag in the answer). Show and announce the failure even when tools match, and clear the flag on each new search and on close.
- Duplicate of: none

### COPY-01-03
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes. Line 148 is Google and Discord, 199 is the email link, 268 is password sign-in, 308 is sign-up.
- Reason: all four lines set the message to error.message from the login service. lib/auth/login-errors.ts covers only codes that arrive in the page address, so nothing else catches these.
- Fix check: safe with this change: the form has noValidate, so a mistyped email address reaches the service. Keep a separate line for an invalid email address and one for a lost connection, as well as unconfirmed email, weak password and too many tries. Without them, "Check your email and password" would be wrong when the network failed, and "Try again in a minute" would be wrong for a mistyped address. Map on error.code, never on the message text.
- Duplicate of: none

### COPY-01-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: app/games/page.tsx:133 says "Both are free, both run on", and lib/games-catalog.ts has three playable games. Lowered from Medium because the masthead on the same page gives the count and all three cards follow directly.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-01-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (lib/sleeper-handle/validate.ts:38-39)
- Reason: the shared message says "handle" while the field label is "Your own Sleeper username". The new text keeps the full rule.
- Fix check: safe with this change: the finding says no test matches, which is wrong. app/tools/league-pulse/page.test.tsx:103 expects "look like a Sleeper handle" and must be updated in the same commit.
- Duplicate of: none

### COPY-01-06
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: app/actions/sleeper-handle.ts:296 returns "We could not clear that just now." and components/sleeper-handle/account-manager.tsx shows it under a button named "Disconnect @username". No next step is given. The same component already has a better fallback for a thrown error: "We could not disconnect that just now. Try again in a moment."
- Fix check: safe with this change: say "your Sleeper account", because "your account" alone can be heard as the FF Beacon account. Use the same line for the fallback in account-manager.tsx.
- Duplicate of: none

### COPY-01-07
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: components/sleeper-handle/save-handle-form.tsx is the only caller outside tests. It always prints the lookup line above the field, and adds a "Contact us" link after this error (contact is true for "locked"), so contact is said twice.
- Fix check: safe with this change: app/actions/sleeper-handle.test.ts, in the test named "gives the date and time a locked change opens, and says lookups still work", expects "again on" plus the date, "look up any username" and "contact us". The finding did not list it. Keep the form's contact link and the lookup line, then update that test.
- Duplicate of: none

### COPY-01-08
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. Also lib/signal-check/run-manual.ts:25, app/actions/waivers.ts:87, app/tools/faab/actions.ts:147, 231 and 323, and app/tools/trade-calculator/import-actions.ts:208.
- Reason: the text is at every place named and does not say what happened or how long to wait. The open question in the finding is settled: every limit behind this exact line uses a 60 second window. The one-hour limit on saving a trade check has its own message.
- Fix check: safe with this change: update all the pinned tests the finding lists (they were found at those lines). The heading "Slow down a moment" in components/trade-ideas/evaluation-states.tsx:49 is a related line to review at the same time.
- Duplicate of: none

### COPY-01-09
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. The component is also used on the account page (app/my-beacon/account/password-form.tsx:141).
- Reason: components/password-rules.tsx:33 prints a count of met rules under the words "Password strength", in a polite live region. No test pins it.
- Fix check: safe as proposed. "{n} of {m} password requirements met." would match the finished line, "All password requirements met.", if more context is wanted.
- Duplicate of: none

### COPY-01-10
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the constant ends "Ask for a new one from the sign-in page." and the next paragraph starts "On the sign-in page, choose". The constant has two uses, reset-password/actions.ts:128 and reset-password-form.tsx:42, and both end in the same "expired" view with that paragraph.
- Fix check: safe as proposed. No place shows the constant without the paragraph, and no test pins it.
- Duplicate of: none

### COPY-01-11
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the text is as quoted. The new text keeps the condition, the single use and the one hour limit, and still does not reveal whether an account exists.
- Fix check: safe as proposed. Keep {" "} around the email span so COPY-01-01 is not repeated.
- Duplicate of: none

### COPY-01-12
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the text is as quoted, and the glossary says not to tell people to click. Nothing is lost by removing "Almost there."
- Fix check: safe as proposed
- Duplicate of: none

### COPY-01-13
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: line 224 has the button name with no quotation marks and no question mark. Focus is already moved to the email field, so "above" is not needed.
- Fix check: safe as proposed. No test pins it.
- Duplicate of: none

### COPY-01-14
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the button directly before this line reads "Email me a sign-in link", so "We email you" repeats it. "The link works once" keeps the useful fact in plainer words.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-01-15
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the group label at line 342 is "Sign in with a provider" and the group holds exactly two buttons, Google and Discord.
- Fix check: safe as proposed. The same group shows in sign-up mode; the old label had that limit too.
- Duplicate of: none

### COPY-01-16
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: all five lines carry "Please try again", and the glossary asks for "Try again." alone. The search found no test pinning any of these sentences.
- Fix check: safe as proposed. app/my-beacon/account/actions.ts:102 has the same pattern and could go in the same change.
- Duplicate of: none

### COPY-01-17
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the text is as quoted and shows only when othersSignedOut is true, so the shorter claim stays accurate. The other branch is separate and unchanged.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-01-18
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes, but the same pair is also at app/my-beacon/account/password-form.tsx:164
- Reason: the hint is a polite live region heard while typing. The new lines carry the same meaning.
- Fix check: safe with this change: change the account page copy too, so the two password forms do not differ.
- Duplicate of: none

### COPY-01-19
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: "in the header at the top of the page" does say one place twice. Search is at the top on both the desktop and phone headers, so the new line is true at every width. Lowered because the current text is clear.
- Fix check: safe as proposed. app/error-pages.test.tsx does not check these words.
- Duplicate of: none

### COPY-01-20
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: app/global-error.tsx:46 uses "render", and line 64 names a plain link to / "Reload the home page". app/error.tsx uses "Go to the home page" for the same link.
- Fix check: safe as proposed. Keep the plain anchor; the file comment explains why it must be a full page load.
- Duplicate of: none

### COPY-01-21
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, with one correction: "Back to home" is only on Signal Scout (line 62). Would You Rather? says "Back to games" and links to /games.
- Reason: the Long Shot text says "Retry" beside a "Try again" button, and the other two pages have "Retry" buttons. The game name lacks its question mark at would-you-rather/error.tsx:38.
- Fix check: safe with this change: leave the Would You Rather? link as "Back to games". It must not be renamed to the home page. No test pins these words.
- Duplicate of: none

### COPY-01-22
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the text is as quoted. The new text keeps all three possible causes and both cases (league or page).
- Fix check: safe as proposed. No test pins it.
- Duplicate of: none

### COPY-01-23
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the hint is hidden and is the input's description, so it is read whenever the field takes focus. The new text keeps the two keys a person needs.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-01-24
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the hidden status line (268) and the visible line (369-370) say nearly the same thing one after the other. The placeholder "Search players, articles, and tools" does name the three types, and so does the Search button, so the list can be cut.
- Fix check: safe with this change: making the two lines identical does not stop them being read twice. Also hide the visible copy from screen readers with aria-hidden, since the status line carries the same words. The placeholder is the field's only name, so it must stay.
- Duplicate of: none

### COPY-01-25
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the aria-label replaces plain visible text, "My Beacon". That text has no width-dependent class and there is no icon-only version, so the open question in the finding is settled.
- Fix check: safe as proposed (remove the aria-label)
- Duplicate of: none

### COPY-01-26
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. The name "Data source" is also at components/app-shell/app-mobile-nav.tsx (above the source control) and as hidden text in components/source-toggle.tsx.
- Reason: settingsName repeats the format and source just read out. Four names for one setting are present in the panel and its controls.
- Fix check: safe with this change: components/preferences-menu.test.tsx expects "Format: Format one. Values: Source alpha." with the periods, which the new name keeps. Change the phone menu and the hidden text in source-toggle.tsx at the same time, and shorten or drop the title "Source and format settings", which is read as well.
- Duplicate of: none

### COPY-01-27
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: on a league page the panel prints its own note, and FormatToggle prints a second one. The second is hidden from sight but still in the page while the list is closed, and visible when open, so a screen reader user always has both.
- Fix check: safe with this change: the second note describes the format button and its list (noteId), and the phone menu uses FormatToggle without the first note. Hide it only when the panel passes in its own note id, and point aria-describedby at that id. When the league format is not known yet the name is "This league's own", so the short sentence needs separate wording for that case.
- Duplicate of: none

### COPY-01-28
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the label is as quoted and is spoken for each source that lacks the current format. The comment above it needs the label to start with the visible text and to carry the warning, and the new text does both.
- Fix check: safe with this change: shorten the second branch at line 358 too (no replacement format). Leave the "New format" description alone.
- Duplicate of: none

### COPY-01-29
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the text is as quoted. "will switch" is part of the {switches} text and is what line 91 looks for, so changing only the end keeps the 7 second hold.
- Fix check: safe as proposed. Do not touch "will switch".
- Duplicate of: none

### COPY-01-30
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: both constants read as quoted and are used by the panel and the phone menu. "Ranking site" is wrong for FF Beacon's own values.
- Fix check: safe as proposed. The one test that names them replaces them with empty text.
- Duplicate of: none

### COPY-01-31
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. The same words are the page title at app/my-beacon/draft-tracker/page.tsx:61 and its description at line 16.
- Reason: the hint does not say which drafts are meant. The page says it is for drafts "in person or on any other platform", and its comments separate it from the live Sleeper draft room, so "not on Sleeper" is accurate.
- Fix check: safe with this change: the page heading should change to match, or the menu and page will differ. The heading belongs with the SEO items.
- Duplicate of: none

### COPY-01-32
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, but incomplete. Also app/my-beacon/page.tsx:62 and 88, app/about/page.tsx:187 and 275, app/author/michael/page.tsx:251, and app/guides/fantasy-football-terms/page.tsx:651.
- Reason: the menu and trail say "Rankings Boards" and "Sleeper Leagues" while the pages are titled "My Rankings" and "My Sleeper Leagues". The public page is "Rankings" in the trail and "Rankings Board" in search and the footer.
- Fix check: safe with this change: include the extra places. "board" is already a search keyword for that entry, so nothing needs adding. lib/breadcrumbs.test.ts checks the address of the rankings trail item, not its name.
- Duplicate of: none

### COPY-01-33
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the three descriptions are as quoted, and the first repeats the label. Search matches label, description and keywords together. "breakdown" is still in the first entry's label and keywords, and "free" is still in "free agent".
- Fix check: safe as proposed. For the third, the menu already says "See where a player is available" (lib/site.ts:109), which is shorter and would match.
- Duplicate of: none

### COPY-01-34
- Verdict: NEEDS OWNER INPUT
- Severity after review: Suggestion
- Location correct: yes
- Reason: the text is in the footer on every page and is 27 words, within the limit its own comment sets. The comment says it is the brand mission line and is meant to focus on community and welcome. The short version drops the community message, so it does not keep the full meaning. The question for the owner: should the footer keep the community and welcome message, or become one short line?
- Fix check: safe if approved. The only use is components/site-footer.tsx:120, so structured data is not affected.
- Duplicate of: none

### COPY-01-35
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: both sentences are as quoted. "Tap" and "breadcrumb bar" do not help a keyboard or screen reader user.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-01-36
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the tooltip constants are also the button's spoken name, so the explanation is heard on each visit to the button. The file comment only requires that the name states the action and changes when saved, and the new names do.
- Fix check: safe as proposed. Where the league button shows the words "Bookmark this league", its spoken name should contain those words for voice control, which neither the old nor the new name does. No test pins the text.
- Duplicate of: none

### COPY-01-37
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes, plus a seventh copy at app/my-beacon/bookmarks/bookmarks-manager.tsx:390
- Reason: all six lines are as quoted, and the glossary asks for "We could not" and no "Please".
- Fix check: safe with this change: include the seventh copy. The server answers in app/actions/bookmarks.ts ("Could not save that bookmark. Please try again." and four more) break the same rule and show in the same place.
- Duplicate of: none

### COPY-01-38
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. Only submit-question-form.tsx:101 has "Please check your connection"; the contact and BEAM forms already say it without "Please".
- Reason: the fallback "Something went wrong" is at all three places and does not say whether the message was sent.
- Fix check: safe with this change: for the connection line use the wording already on the rest of the site, "We could not reach the server. Check your connection and try again." Three tests on other tools pin that wording, so a new variant would add a difference.
- Duplicate of: none

### COPY-01-39
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: all the lines are as quoted. "Signal knowledge base" is a second name for the Signal Guide, and the background button's name tells people to tap.
- Fix check: safe with this change: "Close the Signal Guide" twice would confuse. The site search already solves this by taking its background button out of the tab order and hiding it from screen readers, because Escape and the X button close it. The "question received" screen (line 118) also says "Signal knowledge base" and has no After text, and lib/email/guide-emails.ts uses the name too.
- Duplicate of: none

### COPY-01-40
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: raised from Suggestion because one line is not accurate. It says "Nothing is stored on this site", but app/api/donate/webhook/route.ts:194 writes a row to donation_receipts for each completed card donation, with the amount, payment reference and status. So the reassurance should go, not be kept.
- Fix check: safe as proposed. The new first line drops the wrong claim. Keep the card details line as it is.
- Duplicate of: none

### COPY-01-41
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the four descriptions are as quoted and run well past the 120 character guide. The text is used only for the home page cards and no test pins it. Lowered because this is length, not an error.
- Fix check: safe as proposed. The On The Clock version drops trade history and draft awards, and League Pulse drops "save it once"; both are covered on the tools page.
- Duplicate of: none

### COPY-01-42
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. "Unowned" is also at app/tools/free-agent-finder/page.tsx:90, 126 and 296, app/waiver-wire/page.tsx:345 and app/api/og/page/[key]/route.tsx:286.
- Reason: both texts are as quoted, and the glossary (T16) asks for "available". The new sentence keeps the main point.
- Fix check: safe as proposed. Keep "unowned" as a search keyword in lib/site.ts:298. The llms tests check length and links, and the new line passes.
- Duplicate of: none

### COPY-01-43
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the text is as quoted. "Tuned to your exact scoring" overstates a choice from a fixed list of formats, and "trusted" and "trust" sit in one sentence.
- Fix check: safe as proposed. Keep the handling for a single source.
- Duplicate of: none

### COPY-01-44
- Verdict: NEEDS OWNER INPUT
- Severity after review: Suggestion
- Location correct: yes
- Reason: the text is as quoted and is full of figures of speech, but it is deliberate brand voice about the site's own product and contains no wrong fact. The question for the owner: keep the playful "secret sauce" voice for the FF Beacon value, or switch to the plain version, and should "proprietary" stay?
- Fix check: safe if approved. No test pins it.
- Duplicate of: none

### COPY-01-45
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the wording is as quoted. The worry in the finding is real: loadRecentRelays and loadLatestBrief in lib/relays/load.ts ignore the database error and return an empty list or null, so a failed load lands in this same box. The home content is also cached for five minutes.
- Fix check: safe with this change: "No reports yet" would call a failed load empty. Either pass the failure through and show "We could not load the latest reports", or use words true in both cases, such as "No reports to show right now. Open the Beacon Brief for all of them."
- Duplicate of: none

### COPY-01-46
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: "Free to read" (1361) and "Cost to read: Free" (1454-1458) are both there. They are in the same guides section, not different sections as the finding says, which makes the repeat a little stronger.
- Fix check: safe as proposed. It is one item in a wrapping list of three, so removing it leaves two.
- Duplicate of: none

### COPY-01-47
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. app/author/michael/page.tsx:111 is listed in the glossary for the same term.
- Reason: the visible text is "Dynasty, superflex and TEP". The glossary (T14) does not allow "TEP" outside the terms guide, and this is typed text, not a format name from the database.
- Fix check: safe as proposed. The text can wrap.
- Duplicate of: none

### COPY-01-48
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: both versions are as quoted. "We'll skip the invite" tells members about something that is not on their page. The new texts keep the Discord help offer for guests and the draft help for both.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-01-49
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: all the labels are at the lines given. Title Case on buttons goes against the glossary, and "membership status" there means Discord membership, not Beacon Plus.
- Fix check: safe with this change: "Loading" alone would be used for two separate waiting areas and says nothing about what is loading. Use "Loading Discord status" for both. The other labels are fine. No test pins them.
- Duplicate of: none

### COPY-01-50
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, plus components/league-blueprint/blueprint-cta.tsx:51, components/league-blueprint/body-skeleton.tsx:66 and app/leagues/[league_id]/game-plan/page.tsx:182 and 183
- Reason: "trade shapes" is shown to readers with no explanation in all of these places. The glossary calls suggested trades "Trade Ideas".
- Fix check: safe with this change: update the four other places together. No test pins the phrase.
- Duplicate of: none

### COPY-01-51
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "We just launched free fantasy games" will go out of date, and the heading above already says the reader is in the Discord. The "Read about FF Beacon" link shows for members and guests, so cutting that sentence loses nothing.
- Fix check: safe as proposed. The small line above the member heading, "New: free games", dates the same way.
- Duplicate of: none

### COPY-01-52
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the four texts are as quoted, and "analytics gatekeeping" sits under the title "Plain English first".
- Fix check: safe with this change: keep the word "Sleeper" in the intro ("Sleeper league sync, live draft help..."). It says which service is supported, and the After text drops it.
- Duplicate of: none

### COPY-01-53
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: all the lines are as quoted. "Near-even guard" and "reported as unanswered" describe the code, not the benefit.
- Fix check: safe as proposed. The bullets also go into /llms-full.txt; /llms.txt uses only the pitch. No test pins these words.
- Duplicate of: none

### COPY-01-54
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the text is as quoted and its first sentence gives no information. The new text keeps both factors.
- Fix check: safe as proposed. It is different from the other descriptions and longer than the 20 characters the test needs.
- Duplicate of: none

### COPY-01-55
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the three items are as quoted, and the game name lacks its question mark. The new text keeps the account rule for each game.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-01-56
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the texts are as quoted and are read one after another in the form. The lookup line and the cost line shorten without loss.
- Fix check: safe with this change: "After that, you can change it once every 30 days" loses a fact, because the first change is allowed right away with no wait. Use "After that you have one change ready to use, then one every 30 days." The test at save-handle-form.test.tsx:96 needs "once every 30 days", so keep those words or update it. The cost line is pinned in two places: lib/sleeper-handle/limit.test.ts:106 and save-handle-form.test.tsx:132, which the finding missed.
- Duplicate of: none

### COPY-01-57
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the username is said twice in one sentence, "Sleeper name" is off the glossary, and the compact "Manage" link has no fuller spoken name. The larger card already says "Manage your Sleeper connection".
- Fix check: risky because the "Retry" change reaches further than listed. It is also pinned at app/tools/on-the-clock/on-the-clock-client.test.tsx:320, 330 and 331, and the message in lib/on-the-clock/lookup-failure.ts:41 tells people to "press Retry". Button, messages and tests must change together. The other three wording changes are safe on their own, with save-handle-notice.test.tsx:21 updated.
- Duplicate of: none

### COPY-01-58
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. The second sentence is also at app/my-beacon/sleeper-leagues/page.tsx:246.
- Reason: "no stored standing" describes the database. The second line says only "refresh" while a button named "Refresh my leagues" sits directly above it. One part of the reasoning is off: an empty list is never kept, so reloading would also work in this state.
- Fix check: safe as proposed. The button shows in the empty state on both pages, so the new line can be used on both, with page.test.tsx:316 updated.
- Duplicate of: none

### COPY-01-59
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the three texts are as quoted. "Sleeper lists this league as drafting now." follows "The draft is live." and adds nothing.
- Fix check: safe with this change: every item prints a detail paragraph, so removing the text means making detail optional and not drawing an empty paragraph. Set the longer spoken name on the first button only while the list is closed, or it will hide "Show fewer". The tests the finding lists were found.
- Duplicate of: none

### COPY-01-60
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the text is as quoted. The new text keeps both next steps and still does not say the account is gone, which is what the code comment requires.
- Fix check: safe with this change: say "reload the page in a minute". It is clearer than "reload in a minute", and lib/cockpit/member-leagues.test.ts:206 needs those words. The finding missed that test. The two tests it lists must be updated.
- Duplicate of: none

## Not checked

- The live site. Two plain GET requests (/games and /) returned the host's security check page, not the site, so I stopped. Everything here is from the code.
- How any screen reader speaks these lines, and how text wraps on a phone.
- The exact messages and codes the login service returns (COPY-01-03).
- Text stored in the database.
- No tests were run. Pinned text was found by searching, so a partial match could have been missed.
