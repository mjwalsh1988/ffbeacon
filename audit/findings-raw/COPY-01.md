Covered: short interface text in the site shell (header, search, settings panel, bookmarks, Signal Guide panel, donate panel, footer, menus and breadcrumbs), home page (guest and signed-in), tools hub, games hub, login and reset pages, and error and 404 pages. Read as code only, against audit/recon/microcopy-glossary.md. Order is roughly most useful first, then by page.

### COPY-01-01
- Category: Microcopy
- Severity: Medium
- Title: Sign-in link message runs two words together
- Before: "Check{email} for a sign-in link."
- After: "Check {email} for a sign-in link."
- What is wrong: There is no space between "Check" and the email address. The line shows and reads aloud as one word, such as "Checkyou@example.com". It is the only confirmation a person gets after asking for a sign-in link.
- Location: app/login/login-form.tsx:548, /login
- Evidence: the source is `Check<span className="font-semibold">{status.email}</span> for a`, with no space before the span.
- How checked: code trace only
- Proposed fix: add {" "} between "Check" and the span, as the two messages below it already do.
- What the fix could break: nothing found. No test match for this line.
- Needs database change: no
- Effort: small
- Confidence: high, the missing space is in the source

### COPY-01-02
- Category: Microcopy
- Severity: Medium
- Title: A failed search says there are no matches
- Before: "No matches for \"{text}\". Try a player name, an article title, or a tool."
- After: "Search did not load. Try again." (only when the request failed; keep the current text for a real empty result)
- What is wrong: When the search request fails, the code empties the lists and shows the "No matches" text. A person is told a player does not exist when the site could not look. The glossary says a failed load is never called empty.
- Location: components/site-search.tsx:142-146 and 374-378, the Search box in the header on every page
- Evidence: the catch block calls setPlayers([]) and setArticles([]). The response status is never checked, so an error answer that is valid JSON also becomes an empty list.
- How checked: code trace only
- Proposed fix: keep a "failed" flag, set it in the catch block and when res.ok is false, and show and announce the new line in that case. Pages and tools still match on the device, so keep showing those.
- What the fix could break: the hidden status line must say the same thing as the visible line, or a screen reader user still hears "no results".
- Needs database change: no
- Effort: small
- Confidence: high, the failure path is visible in the code

### COPY-01-03
- Category: Microcopy
- Severity: Medium
- Title: Sign-in errors show the login service's own technical wording
- Before: "{error.message}" (whatever text the login service returns)
- After: "We could not sign you in. Check your email and password, then try again." for password sign-in; "We could not send the link. Try again in a minute." for the email link; "We could not create your account. Try again." for sign-up; "We could not open that sign-in page. Try again." for Google and Discord
- What is wrong: Four places print the raw message from the login service. That wording is written for developers, can change without notice, and may not say what to do next. The rest of the site uses plain "We could not" sentences.
- Location: app/login/login-form.tsx:148, 199, 268, 308, /login
- Evidence: `setStatus({ kind: "error", message: error.message })` at each line. lib/auth/login-errors.ts already turns codes into plain sentences for errors that arrive in the address.
- How checked: code trace only. Which line belongs to which sign-in method must be matched when fixing.
- Proposed fix: map the known error codes to plain lines in lib/auth/login-errors.ts. Keep separate lines for an unconfirmed email, a weak password and too many tries, because those need different next steps. Use the lines above for everything else.
- What the fix could break: a single generic line would hide useful causes, so the specific cases must be kept. The wording must not reveal whether an account exists.
- Needs database change: no
- Effort: medium
- Confidence: medium, the raw text is certain but the exact messages were not seen

### COPY-01-04
- Category: Microcopy
- Severity: Medium
- Title: Games page says there are two games, but there are three
- Before: "Both are free, both run on the same data behind the rankings board."
- After: "All free, all built on the data behind our rankings."
- What is wrong: "Both" is wrong. The page lists Signal Scout, Would You Rather? and Long Shot. A person who hears "both" may stop after the second one.
- Location: app/games/page.tsx:133, /games
- Evidence: lib/games-catalog.ts has three entries (descriptions at lines 44, 52 and 60).
- How checked: code trace only
- Proposed fix: replace the helper text.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: high, the catalog count is plain

### COPY-01-05
- Category: Microcopy
- Severity: Low
- Title: Username error says "handle" while the field says "username"
- Before: "That doesn't look like a Sleeper handle. Use letters, numbers, and underscores only, up to 32 characters."
- After: "That is not a valid Sleeper username. Use up to 32 letters, numbers, or underscores."
- What is wrong: The field label says "username" and the error calls it a "handle". Someone new to Sleeper may think they are two different things.
- Location: lib/sleeper-handle/validate.ts:39, every place a Sleeper username is typed, including / and the tools
- Evidence: INVALID_HANDLE_MESSAGE.
- How checked: code trace only
- Proposed fix: replace the constant.
- What the fix could break: the message is shared by several tools, so all change together. No test match for the old words.
- Needs database change: no
- Effort: small
- Confidence: high, one shared constant

### COPY-01-06
- Category: Microcopy
- Severity: Low
- Title: "Could not clear that" gives no next step
- Before: "We could not clear that just now."
- After: "We could not disconnect your account. Try again in a minute."
- What is wrong: The button the person pressed says "Disconnect", so "clear that" does not match it. The message also does not say what to do.
- Location: app/actions/sleeper-handle.ts:296, the Sleeper account section of the account page
- Evidence: the error text at that line and the button text in components/sleeper-handle/save-rules-copy.ts:79.
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-07
- Category: Microcopy
- Severity: Low
- Title: Locked Sleeper account error is five sentences and repeats the form
- Before: "You have used your one change. You can change your Sleeper account again on {date}. Until then you can still look up any username. If you saved the wrong account by mistake, contact us."
- After: "You have used your one change. The next one opens on {date}."
- What is wrong: The form around this error already says you can look up any username and already has its own "Contact us" link. A screen reader user hears the same facts two or three times.
- Location: app/actions/sleeper-handle.ts:241, the save-your-username form
- Evidence: components/sleeper-handle/save-handle-form.tsx prints the lookup line and a contact link near the field.
- How checked: code trace only
- Proposed fix: shorten the error and keep the form's contact link.
- What the fix could break: any place that shows this error without the form's contact link would lose the contact step. Check each caller first.
- Needs database change: no
- Effort: small
- Confidence: medium, callers outside the form were not all traced

### COPY-01-08
- Category: Microcopy
- Severity: Low
- Title: "Slow down a moment" does not say how long to wait
- Before: "Slow down a moment and try that again."
- After: "Too many tries. Wait a minute, then try again."
- What is wrong: The message scolds without saying what happened. "A moment" is vague.
- Location: app/actions/sleeper-handle.ts:172 and 292, plus the same text in several tools
- Evidence: the text at those lines.
- How checked: code trace only
- Proposed fix: put the line in one shared constant and use it everywhere.
- What the fix could break: tests pin the exact words: app/actions/waivers.test.ts:173 and 263, app/tools/faab/actions.test.ts:412, app/tools/trade-calculator/actions-order.test.ts:66, import-actions.test.ts:254 and 299, league-actions.test.ts:213, 222 and 238, components/faab/waivers-panel.test.tsx:181-182, components/trade-builder/league-check-builder.test.tsx:364-365. Confirm the limit really clears in about a minute before promising that.
- Needs database change: no
- Effort: medium
- Confidence: medium, the wait time for each limit was not checked

### COPY-01-09
- Category: Microcopy
- Severity: Low
- Title: Password hint announces "strength" when it counts rules
- Before: "Password strength: {n} of {m} requirements met."
- After: "{n} of {m} requirements met."
- What is wrong: The line counts met rules, which is not a strength score. It is announced while typing, so each extra word is heard several times.
- Location: components/password-rules.tsx:33, /login sign-up and /reset-password
- Evidence: the text uses passedCount and rules.length.
- How checked: code trace only
- Proposed fix: drop the first two words.
- What the fix could break: nothing found. No test match.
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-10
- Category: Microcopy
- Severity: Low
- Title: Expired reset link message sends you to the sign-in page twice
- Before: "This reset link has expired or was already used. Ask for a new one from the sign-in page." followed by "On the sign-in page, choose \"Use a password instead\", then \"Forgot your password?\"."
- After: "This reset link has expired or was already used." followed by "To get a new one, choose \"Use a password instead\" on the sign-in page, then \"Forgot your password?\"."
- What is wrong: Two sentences in a row give the same instruction. One is enough.
- Location: lib/password-reset.ts:56 and app/reset-password/reset-password-form.tsx:131-135, /reset-password
- Evidence: the constant and the paragraph under it.
- How checked: code trace only
- Proposed fix: cut the second sentence from the constant and reword the paragraph.
- What the fix could break: if the constant is shown anywhere without the paragraph, that place loses its next step. Search for RESET_LINK_EXPIRED_MESSAGE first.
- Needs database change: no
- Effort: small
- Confidence: high for the repeat, medium for other uses of the constant

### COPY-01-11
- Category: Microcopy
- Severity: Suggestion
- Title: Reset email confirmation is longer than needed
- Before: "If an account exists for {email}, a link to reset your password is on its way. It works once and expires in one hour."
- After: "If {email} has an account, a reset link is on its way. It works once and expires in one hour."
- What is wrong: Same facts in fewer words. It still does not say whether the account exists.
- Location: app/login/login-form.tsx:554-557, /login
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text and keep the "If".
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-01-12
- Category: Microcopy
- Severity: Suggestion
- Title: Sign-up confirmation starts with filler and says "Click"
- Before: "Almost there. We sent a confirmation link to {email}. Click it to activate your account."
- After: "We sent a confirmation link to {email}. Open it to activate your account."
- What is wrong: "Almost there" adds nothing. "Click" assumes a mouse, and the glossary asks for "open".
- Location: app/login/login-form.tsx:562-564, /login
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-01-13
- Category: Microcopy
- Severity: Low
- Title: Forgot-password prompt blends the button name into the sentence
- Before: "Enter your email address above, then choose Forgot your password again."
- After: "Enter your email address, then choose \"Forgot your password?\" again."
- What is wrong: Without quotation marks it reads as "forgot your password again". "Above" also means little to someone using a screen reader.
- Location: app/login/login-form.tsx:224, /login
- Evidence: text at that line.
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-14
- Category: Microcopy
- Severity: Suggestion
- Title: Email link helper can be shorter
- Before: "No password required. We email you a one-time link."
- After: "No password needed. The link works once."
- What is wrong: The button beside it already says a link will be emailed, so the helper repeats it.
- Location: app/login/login-form.tsx:442, /login
- Evidence: text at that line.
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: medium, depends on keeping the button text as it is

### COPY-01-15
- Category: Microcopy
- Severity: Suggestion
- Title: Sign-in button group is named "a provider"
- Before: "Sign in with a provider"
- After: "Sign in with Google or Discord"
- What is wrong: "Provider" is a developer word. Only screen reader users hear it, and it does not say what is in the group.
- Location: app/login/login-form.tsx:342 (aria-label), /login
- Evidence: the label at that line.
- How checked: code trace only
- Proposed fix: replace the label.
- What the fix could break: the label must be updated if a third sign-in button is added.
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-16
- Category: Microcopy
- Severity: Suggestion
- Title: "Please try again" in sign-in and reset errors
- Before: "We could not send the reset email. Please try again."; "We could not finish signing you in. Please try again."; "We could not save your new password. Please try again."; "We could not check your reset link just now. Please try again in a moment."
- After: "We could not send the reset email. Try again."; "We could not finish signing you in. Try again."; "We could not save your new password. Try again."; "We could not check your reset link. Try again in a minute."
- What is wrong: The glossary sets "Try again." without "Please" for every error. These lines still carry it.
- Location: app/login/login-form.tsx:241, lib/auth/login-errors.ts:22, app/reset-password/reset-password-form.tsx:97, app/reset-password/actions.ts:115 and 212
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: remove "Please" and "just now".
- What the fix could break: check the login error tests for the full sentence before changing it.
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-17
- Category: Microcopy
- Severity: Suggestion
- Title: Signed-out-elsewhere line after a password change
- Before: "Any other device that was signed in to this account has been signed out."
- After: "Your other devices have been signed out."
- What is wrong: Same meaning in half the words.
- Location: app/reset-password/reset-password-form.tsx:166, /reset-password
- Evidence: text at that line.
- How checked: code trace only
- Proposed fix: replace the text. Leave the security line below it as it is.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-01-18
- Category: Microcopy
- Severity: Suggestion
- Title: Password match hints can be shorter
- Before: "Matches the new password." and "Doesn't match the new password yet."
- After: "Passwords match." and "Passwords do not match yet."
- What is wrong: These are heard while typing, so shorter is better.
- Location: app/reset-password/reset-password-form.tsx:239-240, /reset-password
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace both.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-01-19
- Category: Microcopy
- Severity: Low
- Title: 404 page help sentence is long
- Before: "The address may be mistyped, or the page may have moved or been removed. To look for a player or a page by name, use the Search button in the header at the top of the page."
- After: "The address may be mistyped, or the page may have moved or been removed. Use Search at the top of the page to find a player or page."
- What is wrong: "In the header at the top of the page" says the same place twice.
- Location: app/not-found.tsx:60-62, any address that does not exist
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the second sentence.
- What the fix could break: nothing found. app/error-pages.test.tsx does not check these words.
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-20
- Category: Microcopy
- Severity: Low
- Title: Whole-site error page uses a developer word and a misleading button
- Before: "Something failed before the page could render. Reloading usually clears it." and button "Reload the home page"
- After: "The page could not load. Reloading usually fixes it." and button "Go to the home page"
- What is wrong: "Render" is a developer word. "Reload the home page" is wrong if the person was on another page. The other error page already says "Go to the home page".
- Location: app/global-error.tsx:46 and 64, any page when the whole layout fails
- Evidence: text at those lines, and app/error.tsx:66 for the matching button.
- How checked: code trace only
- Proposed fix: replace both.
- What the fix could break: nothing found. The page test checks reporting, not words.
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-21
- Category: Microcopy
- Severity: Low
- Title: Game error pages disagree with each other and say "Retry"
- Before: "Something went wrong loading Long Shot. Retry, or head back to the games. Your attempt is saved."; "Something went wrong loading Signal Scout. Retry, or head back and try again in a moment."; "Nothing was recorded, so retrying costs you nothing. If it keeps happening, the other games are unaffected."; buttons "Retry" and "Back to home"; label "Would You Rather"
- After: "We could not load Long Shot. Your attempt is saved. Try again."; "We could not load Signal Scout. Try again in a moment."; "Nothing was recorded. Try again, or play another game."; buttons "Try again" and "Go to the home page"; label "Would You Rather?"
- What is wrong: The Long Shot text says "Retry" but its button says "Try again". The three pages explain the same event in three ways. The agreed button is "Try again", and the game's name has a question mark.
- Location: app/games/long-shot/error.tsx:25; app/games/signal-scout/error.tsx:47, 56, 62; app/games/would-you-rather/error.tsx:38, 44-45, 53
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text. Keep the "saved" and "nothing was recorded" facts.
- What the fix could break: nothing found for these three pages
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-22
- Category: Microcopy
- Severity: Suggestion
- Title: League not-found text is wordy
- Before: "We could not load this Sleeper league, or the page you asked for in it. The address may be wrong, the league may be private, or Sleeper may be temporarily unreachable."
- After: "We could not load this league or page. The address may be wrong, the league may be private, or Sleeper may be down."
- What is wrong: "Temporarily unreachable" is a technical way to say "down". The first sentence can be half as long.
- Location: app/leagues/[league_id]/not-found.tsx:14-16, a league address that does not load
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-01-23
- Category: Microcopy
- Severity: Low
- Title: Hidden search instructions are long
- Before: "Results appear as you type. Use the up and down arrow keys to move between results and press Enter to open the highlighted result, or select any result directly."
- After: "Results appear as you type. Use the arrow keys to move and Enter to open."
- What is wrong: Only screen reader users hear this, every time they open search. It is about twice as long as it needs to be.
- Location: components/site-search.tsx:357-359, Search in the header
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-24
- Category: Microcopy
- Severity: Suggestion
- Title: Search start hint is read twice in two forms
- Before: "Type at least 2 characters to search players, articles, and tools." (visible) and "Type at least 2 characters to search." (status line)
- After: "Type at least 2 characters." in both places
- What is wrong: Two near-identical sentences sit side by side, so a screen reader user can hear both. The search box already says what it covers.
- Location: components/site-search.tsx:268 and 369-370, Search in the header
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: use the one short line for both.
- What the fix could break: confirm that the search field label or placeholder names players, articles and tools before removing the list here.
- Needs database change: no
- Effort: small
- Confidence: medium, how screen readers speak it was not tested

### COPY-01-25
- Category: Microcopy
- Severity: Suggestion
- Title: My Beacon link has a longer spoken name than its text
- Before: "Go to your My Beacon dashboard"
- After: "My Beacon" (remove the aria-label)
- What is wrong: "Your My Beacon" is awkward. A link is already announced as a link, so "Go to" is not needed.
- Location: components/site-header-controls.tsx:244, the header on every page when signed in
- Evidence: the aria-label at that line.
- How checked: code trace only
- Proposed fix: remove the label if the words "My Beacon" are visible at every width. If any width shows only an icon, set the label to "My Beacon".
- What the fix could break: an icon-only version would lose its name if the label is removed.
- Needs database change: no
- Effort: small
- Confidence: medium, visible text at each width was not checked in a browser

### COPY-01-26
- Category: Microcopy
- Severity: Low
- Title: Settings button name is long and repeats itself
- Before: "Format: {format}. Values: {source}. Data source and league format settings" and, on a phone, "Change. Data source and league format settings"
- After: "Format: {format}. Values: {source}. Change" and, on a phone, "Change format and values"
- What is wrong: The first name says format and source, then says them again. The panel also uses four names for one setting: "Data source", "Source", "Values" and "Value settings".
- Location: components/preferences-menu.tsx:144, 161-164 and 203, the strip at the top of every page
- Evidence: the settingsName constant and the aria-label at those lines.
- How checked: code trace only
- Proposed fix: use the new names, and use "Value source" as the one name for the setting inside the panel.
- What the fix could break: the spoken name must still contain the visible text for voice control. No test match for the old settings words.
- Needs database change: no
- Effort: small
- Confidence: high for the repeat, medium for the best single name

### COPY-01-27
- Category: Microcopy
- Severity: Low
- Title: Two notes in one panel say the same thing about league pages
- Before: "This league uses its own format, {X}. Your choice here, {Y}, is for the rest of the site." and "League pages use the league's own format. Your choice applies to other pages."
- After: "This league uses {X}. Your choice, {Y}, applies everywhere else." (inside a league only), with the second note hidden there
- What is wrong: On a league page both notes can appear in the same panel and give one fact twice.
- Location: components/preferences-menu.tsx:230-231 and components/format-toggle.tsx:261, the settings panel on league pages
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: shorten the first and do not show the second when the first is shown.
- What the fix could break: the first note has an id, so it may be the description of the format buttons. Keep the id.
- Needs database change: no
- Effort: small
- Confidence: medium, whether both show at once was read from code and not seen

### COPY-01-28
- Category: Microcopy
- Severity: Low
- Title: Value source button gives a 30-word warning
- Before: "{S} (changes format). Warning: selecting this will switch your format from {A} to {B} because {S} doesn't provide values for {A}."
- After: "{S} (changes format). {S} has no {A} values, so your format will change to {B}."
- What is wrong: The fact is useful but takes too long to hear, and this is spoken for every source that lacks the format.
- Location: components/source-toggle.tsx:357, the settings panel
- Evidence: the label at that line.
- How checked: code trace only
- Proposed fix: replace the text. Keep "{S} (changes format)" first because it is the visible text.
- What the fix could break: the comment at lines 347-354 says the split between label and tooltip is deliberate, so read it first.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-01-29
- Category: Microcopy
- Severity: Suggestion
- Title: Loading announcement for a source change can be shorter
- Before: "Loading {S} values. {switches} to {B} because {S} doesn't provide values for {A}."
- After: "Loading {S} values. {switches} to {B}: {S} has no {A} values."
- What is wrong: Fewer words for the same warning, and it matches the button text in COPY-01-28.
- Location: components/source-toggle.tsx:187, the settings panel
- Evidence: text at that line.
- How checked: code trace only
- Proposed fix: change only the words after "{B}".
- What the fix could break: the code at line 91 looks for the words "will switch" to decide how long the message stays, and components/preferences-menu-saved.test.tsx:97 checks for them. Those words must stay.
- Needs database change: no
- Effort: small
- Confidence: high, the dependency was found in code

### COPY-01-30
- Category: Microcopy
- Severity: Low
- Title: Help text for source and format is wordy
- Before: "Pick which fantasy ranking site we should pull player values from across the app." and "Pick your league's scoring format so the values match how your league actually plays."
- After: "Choose whose player values you see across the site." and "Choose your league's scoring so the values match it."
- What is wrong: "Pull from across the app" is developer language. Some values are our own, so "ranking site" is not always true.
- Location: components/info-tooltip.tsx:321 and 323, the info buttons in the settings panel and the phone menu
- Evidence: SOURCE_INFO_TOOLTIP and FORMAT_INFO_TOOLTIP.
- How checked: code trace only
- Proposed fix: replace both constants.
- What the fix could break: this text is the whole spoken name of the info button, so it must stay a full sentence.
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-31
- Category: Microcopy
- Severity: Low
- Title: Menu hint "a draft we cannot see" is unclear
- Before: "Track a draft we cannot see"
- After: "Track a draft not on Sleeper"
- What is wrong: A person cannot know which drafts the site can see. The real rule is that it is for drafts held outside Sleeper.
- Location: lib/nav-tree.ts:311, the main menu
- Evidence: the hint at that line.
- How checked: code trace only
- Proposed fix: replace the hint.
- What the fix could break: if this page is also for Sleeper mock drafts or private drafts, the new words would be too narrow. Confirm first.
- Needs database change: no
- Effort: small
- Confidence: medium, the page's full purpose was not traced

### COPY-01-32
- Category: Microcopy
- Severity: Low
- Title: Menu and trail names differ from the agreed page names
- Before: "Rankings Boards"; "Sleeper Leagues"; "Rankings Board"
- After: "My Rankings"; "My Sleeper Leagues"; "Rankings"
- What is wrong: The glossary uses "Rankings" for the public page and "My Rankings" for your own. "Rankings Board" and "Rankings Boards" differ by one letter, which is very easy to mishear.
- Location: lib/nav-tree.ts:274 and 288; lib/breadcrumbs.ts:66-67; lib/site.ts:151 and 590; app/games/page.tsx:109
- Evidence: labels at those lines.
- How checked: code trace only
- Proposed fix: change all of them in one step so the menu, trail, search and footer agree.
- What the fix could break: the site search matches on the label, so add "board" as a search keyword. The trail names are also in the breadcrumb data search engines read, see "Flagged for SEO".
- Needs database change: no
- Effort: small
- Confidence: high for the mismatch

### COPY-01-33
- Category: Microcopy
- Severity: Suggestion
- Title: Three search result descriptions can be shorter
- Before: "Beacon Breakdown: who should I start this week"; "This week's forecast for every game, read for fantasy"; "Is he free in any of your leagues?"
- After: "Who to start this week"; "This week's forecast for every game"; "See which of your leagues have a player available"
- What is wrong: The first repeats the tool name that is already in the label above it. "Read for fantasy" has no clear meaning.
- Location: lib/site.ts:175, 291, 297, Search in the header
- Evidence: descriptions at those lines.
- How checked: code trace only
- Proposed fix: replace the text and keep any lost words as search keywords.
- What the fix could break: search matches label, description and keywords, so "free" and "breakdown" must still find these entries.
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-34
- Category: Microcopy
- Severity: Suggestion
- Title: Footer line about the site is long
- Before: "Fantasy football for everyone. We're building a welcoming, supportive community where every manager belongs, whether you're new to the game, a lifelong veteran, or playing by ear."
- After: "Fantasy football for everyone, whether you're new, a veteran, or playing by ear."
- What is wrong: It is on every page and says "everyone" and "every manager belongs" for the same idea.
- Location: lib/site.ts:9, the footer on every page
- Evidence: SITE.about, used by components/site-footer.tsx.
- How checked: code trace only
- Proposed fix: replace the text if the owner agrees. It is also a mission line, so this is a matter of taste.
- What the fix could break: check that structured data does not also use it.
- Needs database change: no
- Effort: small
- Confidence: medium, partly brand voice

### COPY-01-35
- Category: Microcopy
- Severity: Low
- Title: Bookmark panel tells you to "tap" and to find "the breadcrumb bar"
- Before: "Pages you saved with the bookmark button. Tap one to go straight there." and "Nothing saved yet. On any page, press the bookmark button at the right of the breadcrumb bar and it will appear here."
- After: "Pages you saved." and "Nothing saved yet. Use the bookmark button near the top of any page."
- What is wrong: "Tap" does not fit a keyboard or screen reader. "Breadcrumb bar" is a web design term. A list of links does not need instructions.
- Location: components/bookmarks/bookmarks-launcher.tsx:172 and 183-184, the Bookmarks panel
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace both.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-36
- Category: Microcopy
- Severity: Suggestion
- Title: Bookmark buttons explain what a bookmark is for
- Before: "Save this page to your bookmarks so you can jump straight back to it."; "Remove this page from your bookmarks."; "Bookmark {league} so you can open it in one press"
- After: "Bookmark this page"; "Remove this bookmark"; "Bookmark {league}"
- What is wrong: These are the full spoken names of buttons met on every page. People know what a bookmark does.
- Location: components/bookmarks/bookmark-toggle.tsx:58-59 and bookmark-league-button.tsx:109, every page when signed in
- Evidence: the tooltip constants are also used as the aria-label (bookmark-toggle.tsx:130).
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-37
- Category: Microcopy
- Severity: Suggestion
- Title: Bookmark errors do not follow the error pattern
- Before: "Could not reach the server. Please try again."
- After: "We could not reach the server. Try again."
- What is wrong: The glossary sets "We could not" and "Try again." for every error. This text appears six times.
- Location: components/bookmarks/store.ts:196; use-bookmark-actions.ts:127, 145, 162, 181; use-bookmark-target.ts:93
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: use one shared constant.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-38
- Category: Microcopy
- Severity: Low
- Title: Fallback form errors do not say what failed
- Before: "Something went wrong. Please try again." and "We could not reach the server. Please check your connection and try again."
- After: "We could not send that. Try again." and "We could not reach the server. Check your connection, then try again."
- What is wrong: "Something went wrong" does not tell the person whether the message was sent.
- Location: components/signal-guide/submit-question-form.tsx:95 and 101; components/contact-panel.tsx:78; components/beam/beam-learn-form.tsx:78
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-39
- Category: Microcopy
- Severity: Suggestion
- Title: Signal Guide question form says things twice
- Before: "Not finding what you're looking for?" with "Send us your question and we'll get it added to the Signal knowledge base."; "Didn't find what you needed on {page}? Send your question and we'll add it to the Signal knowledge base."; "Add your email and we'll reply with the answer once it's ready. Sharing it guarantees a response from our team."; "Close the Signal Guide by tapping outside it"
- After: "Can't find your answer?" with "Send us your question and we'll add it to this guide."; "Your question about {page} will be added to this guide."; "Add your email to get a reply."; "Close the Signal Guide"
- What is wrong: The second screen repeats the first. The email hint makes one promise in two sentences. "Signal knowledge base" is a second name for the Signal Guide, and "tapping" does not fit a keyboard.
- Location: components/signal-guide/guide-panel.tsx:216, 328, 331; components/signal-guide/submit-question-form.tsx:118, 152-153, 214-215
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text. For the name, use "Signal Guide" everywhere.
- What the fix could break: the backdrop button would share its name with the X button. If two names are wanted, keep "Close the Signal Guide, background". The "Not finding" line is an h2 inside a panel that opens on request, so it has no search value.
- Needs database change: no
- Effort: small
- Confidence: high for the repeats

### COPY-01-40
- Category: Microcopy
- Severity: Suggestion
- Title: Donate panel helper lines can be shorter
- Before: "One-time, in US dollars. Nothing is stored on this site and nothing repeats next month."; "Card and wallet donations are switched off at the moment. PayPal and Venmo work as normal and reach exactly the same place."; "PayPal and Venmo both go to {handle}, and both open in a new tab with the amount already filled in."
- After: "One time only, in US dollars."; "Card donations are off right now. PayPal and Venmo still work."; "PayPal and Venmo go to {handle} and open in a new tab with the amount filled in."
- What is wrong: "One-time" already says it does not repeat. The other lines carry extra words.
- Location: components/donate/donate-form.tsx:225, 390, 428, the Donate panel and /donate
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text. The line "Your card details never touch this site" at line 383 keeps the privacy fact, so leave that.
- What the fix could break: when card payments are off, line 383 is hidden, but no card details are asked for then either.
- Needs database change: no
- Effort: small
- Confidence: medium, the storage claim may be wanted as reassurance

### COPY-01-41
- Category: Microcopy
- Severity: Low
- Title: Home page tool cards are far longer than the short-text rule
- Before: League Pulse (line 133): "Type in your Sleeper username, or save it once and skip the typing, and pull back every league you are in: real rosters, recent trades, draft picks, and power rankings tuned to each league's own scoring."
  FAAB (161): "Heading into waivers and not sure what to spend? Get a recommended bid range that weighs a player's real value against how badly your roster needs them, in plain English."
  Manager Pulse (175): "About to offer a trade and want to know who you are dealing with? Type their Sleeper username and see four seasons of how they actually play: the players they keep buying, what they overpay for, and how often they win."
  On The Clock (182): "Drafting right now? Connect your live Sleeper draft and we will call out where your team needs help, run trade offers with a calculator and an analyzer for startup and rookie drafts, and open every team roster, the full trade history, live power rankings, and startup draft grades and awards."
- After: League Pulse: "Enter your Sleeper username to see every league you are in: rosters, trades, draft picks, and power rankings by each league's own scoring."
  FAAB: "Get a bid range that weighs a player's value against how badly your roster needs him."
  Manager Pulse: "Enter any Sleeper username to see four seasons of how they play: who they keep buying, what they overpay for, and how often they win."
  On The Clock: "Connect your live Sleeper draft for help with every pick: team needs, trade offers, every roster, live power rankings, and startup draft grades."
- What is wrong: The cards run from about 170 to 290 characters against a target near 120. Several open with a question the reader did not ask. A person listening must sit through each one to reach the next tool.
- Location: app/page.tsx:133, 161, 175, 182, /
- Evidence: TOOL_CARD_CONTENT at those lines.
- How checked: code trace only
- Proposed fix: replace the four descriptions. The trade calculator and custom rankings cards carry search phrases and are listed under "Flagged for SEO".
- What the fix could break: less text on the home page. Do this together with the SEO findings.
- Needs database change: no
- Effort: small
- Confidence: medium, the cards also sell the tools

### COPY-01-42
- Category: Microcopy
- Severity: Low
- Title: Free Agent Finder text uses the word "unowned"
- Before: "Heard a name on Sunday morning? Check that one player against every Sleeper league you are in at once and see which ones still have him unowned." and "Check one player against every Sleeper league you are in at once and see which ones still have him unowned. Your platform can only answer for the league you are looking at. This answers for all of them."
- After: "Check one player against all your Sleeper leagues at once and see where he is available."
- What is wrong: The glossary uses "available" or "free agent", never "unowned". The hub version then uses two more sentences to say what the first already said.
- Location: app/page.tsx:168, /; lib/tools-catalog.ts:157, /tools
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: use the one short sentence in both places.
- What the fix could break: the catalog text also goes into /llms.txt and /llms-full.txt. The test lib/llms/build.test.ts:257 needs more than 20 characters, which this has, and line 230 needs every description to be different, which it is.
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-43
- Category: Microcopy
- Severity: Suggestion
- Title: Rankings intro on the home page
- Before: "Compare {n} trusted ranking sources side by side, or just trust our own FF Beacon number. Every set of rankings is tuned to your exact scoring, across {m} league types. Pick yours once and the whole site follows along."
- After: "Compare {n} ranking sources, or use our own FF Beacon value. Pick from {m} league types once and the whole site follows."
- What is wrong: It uses "trusted" and "trust" back to back. "Your exact scoring" also overstates it, because you pick from a set list of league types.
- Location: app/page.tsx:856-860, /
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text and keep the singular form for one source.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: medium, borders on marketing copy

### COPY-01-44
- Category: Microcopy
- Severity: Suggestion
- Title: FF Beacon value card is written as slang
- Before: Tag "Our secret sauce", then "Our own number, and we keep the recipe behind the counter. A proprietary model does the heavy number-crunching, AI-powered analytics sweat the close calls, and our founder and team add the human read that pure math always misses. What you get is a single FF Beacon value, tuned to cut through the noise instead of echoing it."
- After: Tag "Our own values", then "A model does the math, AI helps with the close calls, and our team adds the human read. The result is one FF Beacon value."
- What is wrong: Four figures of speech carry three facts. People whose first language is not English, and anyone listening, must work to find them.
- Location: app/page.tsx:976 and 985-989, /
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace both. The new text drops the word "proprietary"; keep it if the owner wants it.
- What the fix could break: brand voice, so the owner should choose.
- Needs database change: no
- Effort: small
- Confidence: medium, a matter of voice

### COPY-01-45
- Category: Microcopy
- Severity: Low
- Title: Empty news box talks about "the desk"
- Before: "The desk has not accepted a report yet. The rankings, the FAAB calculator, and league sync are live and updating daily."
- After: "No reports yet. New ones will appear here."
- What is wrong: "The desk has not accepted a report" is internal language. The second sentence is about other parts of the site.
- Location: app/page.tsx:1116-1117, / when there are no Beacon Brief reports
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: check that a failed load does not land in this same box. That would call a failure empty.
- Needs database change: no
- Effort: small
- Confidence: high for the wording

### COPY-01-46
- Category: Microcopy
- Severity: Suggestion
- Title: "Cost to read: Free" repeats "Free to read"
- Before: "Cost to read" / "Free"
- After: (remove this tile)
- What is wrong: The same home page already says "Free to read". The tile looks like a figure but holds none.
- Location: app/page.tsx:1454-1458, repeating app/page.tsx:1361, /
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: remove the tile. The two lines are in different sections, so this is optional.
- What the fix could break: spacing of the row of tiles beside it
- Needs database change: no
- Effort: small
- Confidence: medium, the two are not next to each other

### COPY-01-47
- Category: Microcopy
- Severity: Low
- Title: Visible "TEP" on the home page
- Before: "Dynasty, superflex and TEP"
- After: "Dynasty, superflex and TE premium"
- What is wrong: The glossary does not allow "TEP" on screen. New players will not know it, and a screen reader says it as a word or as letters.
- Location: app/page.tsx:1654, /
- Evidence: text at that line.
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: slightly wider text in a small tile. Check at 360 pixels wide.
- Needs database change: no
- Effort: small
- Confidence: high, glossary rule

### COPY-01-48
- Category: Microcopy
- Severity: Suggestion
- Title: Closing home page message is long in both versions
- Before: Member: "Thanks for being part of the crew, so we'll skip the invite. Our tools are free and ready to use, from live draft help to trade grades and waiver bids. Drafting tonight? Connect your live Sleeper draft and let On The Clock call out your team's needs pick by pick." Guest: "Jump into our Discord for free lineup, trade, and draft advice from real fantasy players, no matter how new you are. Drafting tonight? Connect your live Sleeper draft and let On The Clock call out your team's needs pick by pick."
- After: Member: "Our tools are free and ready to use. Drafting tonight? Connect your Sleeper draft and On The Clock calls out your team's needs pick by pick." Guest: "Get free lineup, trade, and draft advice from real fantasy players, however new you are. Drafting tonight? Connect your Sleeper draft and On The Clock calls out your team's needs pick by pick."
- What is wrong: "So we'll skip the invite" tells a member about something they will not see. The page has already listed the tools.
- Location: app/page.tsx:1750-1751, /
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace both.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: medium, borders on marketing copy

### COPY-01-49
- Category: Microcopy
- Severity: Suggestion
- Title: Small home page button and loading labels
- Before: "Player Rankings"; "Free Tools"; "Explore our fantasy tools"; "Loading membership status"; "Loading our Discord community's live numbers"
- After: "Player rankings"; "Free tools"; "See all tools"; "Loading"; "Loading Discord numbers"
- What is wrong: Buttons should be in sentence case. One page has several names for the link to /tools. The loading lines are only heard, and "membership status" can be mistaken for the paid Beacon Plus plan.
- Location: app/page.tsx:376, 440, 1759, 456 and 1804, 485, /
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the labels.
- What the fix could break: "See all tools" is already used at line 613, so both links will match, which is correct because both go to /tools.
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-50
- Category: Microcopy
- Severity: Low
- Title: Blueprint strip uses the jargon "trade shapes"
- Before: "Pick any team in your Sleeper league and get a one-page plan: grades by position, who to buy and sell, three trade shapes with a grade on each, and the two managers most likely to deal. Share it as a picture."
- After: "Pick any team in your Sleeper league for a one-page plan: position grades, who to buy and sell, three graded trade ideas, and the two managers most likely to deal. Share it as a picture."
- What is wrong: Nobody outside the product knows what a "trade shape" is.
- Location: components/blueprint-feature-strip.tsx:77-78, /
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: if the Blueprint page calls them "trade shapes", change it there too.
- Needs database change: no
- Effort: small
- Confidence: high for the jargon

### COPY-01-51
- Category: Microcopy
- Severity: Low
- Title: Tools hub member message will go out of date
- Before: "You're already part of the crew, so we'll skip the invite. We just launched free fantasy games. Take a break from the tools and see how sharp your instincts really are." (guest version: "Drop into our Discord for free help from real fantasy players on any tool here. Want to know what shaped these ones and who is behind them? Read about FF Beacon.")
- After: "Take a break and play one of our free fantasy games." (guest version: "Get free help in our Discord from real fantasy players on any tool here.")
- What is wrong: "We just launched" stops being true with time. The heading above already says the person is in the Discord. The end of the guest version repeats the button under it.
- Location: app/tools/page.tsx:262-263, /tools
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace both.
- What the fix could break: confirm the guest view shows a link to the About page before removing that sentence.
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-52
- Category: Microcopy
- Severity: Suggestion
- Title: Tools hub intro and principle cards
- Before: "Real Sleeper league sync, live draft help, trade grades, and confident waiver bids in one place. All built to work the same by eye or by ear."; "Every control is keyboard-navigable and announces clearly. No traps, no silent updates, no chart that won't read aloud."; "The metric is defined in the same view where you use it. No insider vocabulary, no analytics gatekeeping."; "Pick your scoring format and ranking source once. Every tool on the site follows along automatically."
- After: "League sync, live draft help, trade grades, and waiver bids, built to work by eye or by ear."; "Every control works by keyboard, and every chart and update can be read aloud."; "Terms are explained where you use them."; "Pick your scoring format and ranking source once. The tools follow."
- What is wrong: "Keyboard-navigable" and "analytics gatekeeping" are not plain English, on a card titled "Plain English first".
- Location: app/tools/page.tsx:79, 206, 211, 216, /tools
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: nothing found. League tools use the league's own format, so "The tools follow" is as loose as today's text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-01-53
- Category: Microcopy
- Severity: Suggestion
- Title: Tool card points that are vague or use "Tap"
- Before: "Every league tied to your Sleeper username, and saving it once means no typing at all"; "Tap any team to see a full breakdown of their roster"; "A clear margin and a near-even guard so tiny edges aren't oversold"; "A league we hold no rosters for is reported as unanswered, not as a yes"; label "Waivers & bids"
- After: "Every league on your Sleeper username, and you can save it once"; "Open any team for a full roster breakdown"; "A clear margin, and close trades called close"; "If we have no rosters for a league, we say so"; label "Waivers and bids"
- What is wrong: "Near-even guard" and "reported as unanswered" describe how the code works. "Tap" does not fit a keyboard.
- Location: lib/tools-catalog.ts:61, 64, 77, 162, 98 and 154, /tools
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: the catalog is also used for /llms.txt and /llms-full.txt, so they change too. The tests there check links and length, not these words.
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-54
- Category: Microcopy
- Severity: Suggestion
- Title: FAAB pitch on the tools hub
- Before: "Take the guesswork out of waiver Tuesday. Get a recommended bid range that factors in the player's actual value and how badly your roster needs them."
- After: "Get a bid range based on the player's value and how badly your roster needs him."
- What is wrong: The first sentence is a slogan. The second has extra words.
- Location: lib/tools-catalog.ts:101, /tools
- Evidence: text at that line.
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: also changes /llms.txt. It must stay different from every other description there (lib/llms/build.test.ts:230).
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-01-55
- Category: Microcopy
- Severity: Low
- Title: Games hub "How these work" list is long and drops a question mark
- Before: "Every round is built from the same player data behind the rankings board, so what you learn playing carries straight into a draft."; "Signal Scout needs no account at all. Would You Rather gives you a few rounds first, then asks for one, so a vote can be counted once per person. Long Shot needs one for every round, because everyone plays the same five prompts each day."; "Each game is playable by keyboard, and every clue is text, so a round reads the same by ear as by eye."
- After: "Every round uses the same player data as our rankings."; "Signal Scout needs no account. Would You Rather? gives you a few rounds, then asks for one so each person votes once. Long Shot always needs one."; "Every game works by keyboard, and every clue is text."
- What is wrong: The useful fact, which games need an account, is buried in reasons. The game's name is "Would You Rather?" with a question mark.
- Location: app/games/page.tsx:88-99, /games
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the three items.
- What the fix could break: nothing found
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-56
- Category: Microcopy
- Severity: Suggestion
- Title: Rules shown when saving a Sleeper username
- Before: "You can still look up any other username on every tool. A lookup never changes your saved account."; "This first save does not count as a change. After it you can change your account once, then once every 30 days."; "This uses your one change. The next change opens 30 days after you agree, on about {date}."
- After: "You can still look up any username. That never changes your saved account."; "This first save does not count as a change. After that, you can change it once every 30 days."; "This uses your one change. The next one opens in 30 days, about {date}."
- What is wrong: These are read one after another in one form. "Once, then once every 30 days" is hard to follow by ear.
- Location: components/sleeper-handle/save-rules-copy.ts:13, 28, 31, 48, the save-your-username form on / and the account page
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text, and give line 28 the same ending as line 31. Leave the disconnect message at line 81 alone: it is long, but each part is a real limit and tests pin it.
- What the fix could break: lib/sleeper-handle/limit.test.ts:85, 92 and the cost sentence check below it pin these words, and components/sleeper-handle/save-handle-form.test.tsx:96 looks for "once every 30 days", which the new text keeps.
- Needs database change: no
- Effort: small
- Confidence: medium, the first change is allowed right away and the new line must not suggest a wait

### COPY-01-57
- Category: Microcopy
- Severity: Suggestion
- Title: Sleeper account card wording
- Before: "Look up anyone here. It does not change your saved account, @{x}, and Beacon Plus benefits apply only to @{x}."; button "Retry"; link "Manage"; "A free account saves your Sleeper name, and FF Beacon opens straight to your leagues from then on."
- After: "Look up anyone here. Your saved account stays @{x}, and Beacon Plus benefits apply only to it."; button "Try again"; link "Manage account"; "A free account saves your Sleeper username, so FF Beacon opens to your leagues."
- What is wrong: The username is read twice in one sentence. "Manage" alone does not say what it manages when links are read as a list. "Sleeper name" should be "Sleeper username".
- Location: components/sleeper-handle/handle-gate.tsx:170-172; identity-card.tsx:343 and 287; save-handle-notice.tsx:35; / and the tools
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text. If "Manage" has a fuller spoken name already, leave it.
- What the fix could break: tests look for a button named "Retry": identity-card-retry.test.tsx:46-58, app/tools/faab/league-panel-retry.test.tsx:75, app/tools/who-should-i-start/league-panel-retry.test.tsx:66. Messages that say "press Retry" must change at the same time (app/tools/who-should-i-start/actions.test.ts:41 and lib/on-the-clock/lookup-failure.test.ts:51 pin those). save-handle-notice.test.tsx:21 pins the last sentence.
- Needs database change: no
- Effort: medium
- Confidence: high for the wording, medium for the reach of "Retry"

### COPY-01-58
- Category: Microcopy
- Severity: Low
- Title: Signed-in home: unclear standing and empty-league lines
- Before: "FF Beacon has no stored standing for your team here. Sync to calculate it." and "If you joined a league after this page loaded, refresh to pick it up."
- After: "Sync this league to see how your team stands." and "Joined one recently? Choose Refresh my leagues."
- What is wrong: "No stored standing" describes the database. "Refresh" is vague, because the page has a button named "Refresh my leagues" and reloading the page may show a list kept for up to 15 minutes.
- Location: lib/cockpit/attention.ts:182 and components/cockpit/cockpit-leagues.tsx:260-261, / when signed in
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text. Use the second line only where the button is on the page.
- What the fix could break: app/my-beacon/sleeper-leagues/page.test.tsx:316 pins the second sentence for the other page that shows it.
- Needs database change: no
- Effort: small
- Confidence: high, direct read

### COPY-01-59
- Category: Microcopy
- Severity: Suggestion
- Title: Signed-in home: three smaller labels
- Before: "Show all {n} items that need attention"; "Save and open my Signal"; "Sleeper lists this league as drafting now."
- After: "Show all {n}"; "Save my username"; (remove the third, because the bold line above it already says the league is drafting)
- What is wrong: The first repeats the section heading. The second uses "my Signal" when the page is called "My Signal", and a new member does not know it yet. The third repeats the line above.
- Location: components/cockpit/attention-list.tsx:182; components/cockpit/cockpit-save-handle-form.tsx; lib/cockpit/attention.ts:126 (and 133 for "waiting to draft"); / when signed in
- Evidence: text at those lines.
- How checked: code trace only
- Proposed fix: replace the text. Give the first button a spoken name of "Show all {n} items that need attention", which starts with the visible words, so it still makes sense in a list of buttons.
- What the fix could break: tests pin these: components/cockpit/attention-list.test.tsx:43 and 100, lib/cockpit/attention.test.ts:70, components/cockpit/cockpit-leagues.test.tsx:313.
- Needs database change: no
- Effort: small
- Confidence: medium, mostly preference

### COPY-01-60
- Category: Microcopy
- Severity: Suggestion
- Title: Message when Sleeper cannot confirm a username
- Before: "We could not confirm \"{x}\" with Sleeper just now. If you have changed your Sleeper username, save the new one here. If not, Sleeper may be slow, so reload the page in a minute."
- After: "We could not confirm \"{x}\" with Sleeper. If you changed your username, save the new one here. If not, reload in a minute."
- What is wrong: Same facts in fewer words, and all the next steps are kept.
- Location: lib/cockpit/member-leagues.ts:213, / when signed in and /my-beacon/sleeper-leagues
- Evidence: text at that line.
- How checked: code trace only
- Proposed fix: replace the text.
- What the fix could break: pinned by app/my-beacon/sleeper-leagues/page.test.tsx:271 and components/cockpit/cockpit-leagues.test.tsx:285.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

## Flagged for SEO

Not changed. These are headings, page titles, structured data, or carry search phrases.

- app/page.tsx:152, h3 "Beacon Ranker: Custom Rankings". The full agreed name is "Beacon Ranker: Custom Rankings Builder" (lib/tools-catalog.ts has it).
- app/page.tsx:140 and lib/tools-catalog.ts:73, long descriptions holding "fantasy football trade calculator".
- app/page.tsx:154 and lib/tools-catalog.ts:143, long descriptions holding "fantasy football rankings".
- app/page.tsx:610, 731, 853, 1096, 1332, h1 and h2 headings.
- app/tools/page.tsx:78, page title "Every tool you need, none of the noise." It has no search words.
- app/games/page.tsx:25 and 67, page metadata and title.
- app/error.tsx:50, h1 "Something went wrong".
- app/reset-password/reset-password-form.tsx:130, h2.
- components/sleeper-unavailable.tsx:30, h2, pinned by tests.
- components/cockpit/cockpit-save-handle.tsx, h2 "One step and your Signal is ready", pinned by components/cockpit/cockpit-leagues.test.tsx:311.
- lib/breadcrumbs.ts:77, "Guillotine Calculator". The agreed name is "Guillotine FAAB Calculator". It is also in the breadcrumb data for search engines, and lib/breadcrumbs.test.ts:67 and 73 pin it.
- lib/breadcrumbs.ts:66 and 67, the trail names in COPY-01-32, are in the same breadcrumb data.
- components/tool-loading.tsx:49, "Loading this fantasy football tool.", worded that way on purpose for search (note SEO-T980 in the file).

## Left alone, possibly content

- app/page.tsx:363-365, the mission paragraph at the top of the home page.
- app/page.tsx:1178-1293, guide hints and lessons.
- app/page.tsx:1532-1605, the founder section.
- lib/games-catalog.ts:44, 52, 60, the three game descriptions.
- lib/site.ts:344-537, guide entries in the search list.
- components/donate/donate-launcher.tsx:89, the donation appeal, and the refund wording at the foot of donate-form.tsx, which is close to legal text.

## Not checked

- No page was opened. Text was read from code, so wrapping, what shows at each width, and what a screen reader says aloud were not tested.
- Text stored in the database: Signal Guide entries, admin-edited layout labels and emails.
- The exact messages the login service returns (COPY-01-03).
- The real wait time behind each "Slow down" limit (COPY-01-08).
- The Ask BEAM panel and the contact panel, apart from their fallback error lines.
- The phone menu and the bottom dock were read in part, not line by line.
- Tests were searched for pinned words, not run. A test that matches only part of a sentence could have been missed.
