Reviewed: 123 files, 15255 lines. Skipped: nothing.

### Z01-2-WIR-01
- Category: Wiring
- Severity: Medium
- Title: The monthly Long Shot history job is labeled daily and is never checked for being missed
- What is wrong: The Long Shot history sync runs once a month. The admin pages describe it as "Daily" at a time of day, so it looks broken for most of the month. The health check that emails the owner about jobs that did not run skips this job completely, so if the host never starts it, nobody is told and the game's player history goes stale.
- Location: lib/cron-runs.ts:50, lib/cron-runs.ts:86, lib/cron-runs.ts:407, lib/cron-health.ts:86, lib/cron-health.ts:101; shown at app/admin/page.tsx:542 and app/admin/beacon/runs/page.tsx:92
- Evidence: The job's schedule is "0 12 1 * *" (first of the month). describeCronSchedule reads only the minute, hour and month: `const [minute, hour, , month] = schedule.trim().split(/\s+/);` and ends with "Daily, ${time}". expectationFor returns checked: false whenever dayOfMonth is not "*", and findMissedJobs skips unchecked jobs. The comment at cron-health.ts:86 still says "Nothing in CRON_JOBS uses those today". A run that starts and fails is still reported; only a run that never starts is silent.
- How checked: code trace only
- Proposed fix: In describeCronSchedule, return "Monthly, day 1, <time>" when the day-of-month is a single number. In expectationFor, allow about 32 days for a job with one day-of-month and no weekday. Correct the comment and add a test for each.
- What the fix could break: Little. The daily health email could report this job if it has not run in the last month, which is the intended result.
- Needs database change: no
- Effort: small
- Confidence: high, the schedule and both functions were read directly

### Z01-2-WIR-02
- Category: Wiring
- Severity: Low
- Title: The "My Beacon tile" checkbox on a product does nothing
- What is wrong: The admin product form has a checkbox for showing a product on My Beacon. No page reads it. The My Beacon page shows a fixed orders link based only on the store-wide switch, so ticking or clearing the box saves a value that changes nothing.
- Location: components/admin/products-manager.tsx:20, components/admin/products-manager.tsx:180; app/my-beacon/page.tsx:147
- Evidence: My Beacon uses only `const showOrders = settings.placements.myBeaconTile;`. publicOffer, which filters products by placement, is called in production only for "on-the-clock" (app/tools/on-the-clock/load-room-props.ts:44) and "trade-calculator" (app/tools/trade-calculator/page.tsx:144). The other two placements are filtered in components/commerce/review-strip.tsx, review-rail.tsx and review-offer-section.tsx. The only publicOffer call with "my-beacon" is in a test.
- How checked: code trace only
- Proposed fix: Leave "my-beacon" out of the checkboxes in the product form, keeping any stored value as it is. Alternatively, have My Beacon show the tile only when an active product carries that placement.
- What the fix could break: Hiding the box breaks nothing. Making the page read it would hide the orders link if no product has the box ticked, and customers use that link to reach past orders.
- Needs database change: no
- Effort: small
- Confidence: high, every reader of the placement values was searched for

### Z01-2-WIR-03
- Category: Wiring
- Severity: Low
- Title: Admin text about the PayPal and Venmo waiting time is wrong in two places
- What is wrong: The membership settings page tells the owner that order emails, the locked Game Plan and the Terms still say 24 hours whatever he enters. All three now use his number. Separately, the order page tells him the customer was told "up to 24 hours" even when the setting says something else.
- Location: components/admin/membership-settings-form.tsx:271, components/admin/order-payment-panel.tsx:327
- Evidence: The setting is read by the emails (lib/email/order-emails.ts:775, with settings passed at lib/commerce/orders.ts:705), the locked Game Plan (lib/membership/locked-notice.ts:40, printed at components/membership/locked-game-plan.tsx:124) and the Terms (lib/legal/membership-facts.ts:52, printed at app/terms/page.tsx:573). The order panel has the fixed words "this can take up to 24 hours."
- How checked: code trace only
- Proposed fix: Change the help text to say the number is used everywhere, including emails and the Terms. Pass manualActivationHours into the order payment panel and print it, or drop the figure from that sentence.
- What the fix could break: Nothing beyond wording. The order page would need to pass one more value.
- Needs database change: no
- Effort: small
- Confidence: high, each place that prints the number was found

### Z01-2-WIR-04
- Category: Wiring
- Severity: Low
- Title: Format and source choices are saved to browser storage that nothing reads, and the save can stop the menu from working
- What is wrong: Choosing a scoring format or value source also writes the choice to the browser's local storage. Nothing on the site reads it back, because the cookie and the account hold the real choice. The write has no protection, so in a browser that blocks storage it would throw an error before the page changes, and the menu would close with nothing happening.
- Location: components/format-toggle.tsx:117, components/source-toggle.tsx:133, components/source-toggle.tsx:175
- Evidence: A search of app, components and lib finds setItem for "ffbeacon.format" and "ffbeacon.source" and no getItem for either. `window.localStorage.setItem(LOCAL_STORAGE_KEY, slug);` runs before the save and the page load, outside any try block. Other components wrap the same call in try/catch and say why (components/discord-cta.tsx:59).
- How checked: code trace only
- Proposed fix: Delete the three writes and their key constants. The test stubs for localStorage in the toggle tests can stay or go.
- What the fix could break: Nothing found. No code reads the two keys.
- Needs database change: no
- Effort: small
- Confidence: high that the writes are unused; medium on how often a visitor blocks storage, which was not tested

### Z01-2-WIR-05
- Category: Wiring
- Severity: Low
- Title: The content security policy is in trial mode with nowhere to send its reports
- What is wrong: The site sends a rule list that would limit which scripts can run, in a mode that only reports problems. The plan in the file is to watch the reports and then turn the rules on. No report address is set, so violations appear only in each visitor's own browser console and nobody collects them. The extra protection stays unfinished.
- Location: lib/security-headers.ts:83, lib/security-headers.ts:106, lib/security-headers.ts:117
- Evidence: The header sent is "Content-Security-Policy-Report-Only". The directive list has no report-uri or report-to, and a search of app, components, lib, docs and next.config.ts finds no report endpoint and no securitypolicyviolation listener. The file's own step 2 is to watch "the browser console / a report endpoint".
- How checked: code trace only
- Proposed fix: Add a small, rate-limited report endpoint and point report-uri and report-to at it, or walk the main pages with the console open once and then enforce the policy.
- What the fix could break: Adding reports costs some requests and can be noisy because of browser extensions. Enforcing the policy without a check could block sign-in, analytics or images.
- Needs database change: no, unless reports are to be stored in a new table
- Effort: medium
- Confidence: high, the whole policy string is built in this one file

### Z01-2-WIR-06
- Category: Wiring
- Severity: Low
- Title: Signing out on the Beacon Plus checkout page lands on the sign-in page
- What is wrong: After signing out, a visitor returns to the page they were on, or to the home page if that page needs an account. The Beacon Plus checkout page needs an account but is missing from that list. Someone who signs out there is sent back to checkout, which at once sends them to the sign-in page.
- Location: lib/auth/sign-out-landing.ts:18, lib/auth/sign-out-landing.ts:28
- Evidence: LOCKED_ROOTS holds my-beacon, admin, login, auth, api and reset-password, and isAccountLocked has no case for "plus". app/plus/checkout/page.tsx:69 to 72 redirects a signed-out visitor to /login?next=.
- How checked: code trace only
- Proposed fix: In isAccountLocked, return true when the first segment is "plus" and the second is "checkout", placed before the check that returns early for two-part paths. Add a test case. Landing on /plus would also be reasonable.
- What the fix could break: Nothing expected. /plus itself must stay public.
- Needs database change: no
- Effort: small
- Confidence: high, both files were read

### Z01-2-WIR-07
- Category: Wiring
- Severity: Low
- Title: A value band override for one format can be added but never removed
- What is wrong: The admin can add a special floor and ceiling for a position in one format. There is no control to remove it. Once added, that format ignores later changes to the global band for that position, and the only way back to following the global band is to delete the row in the database by hand.
- Location: components/admin/value-bands-editor.tsx:92, components/admin/value-bands-editor.tsx:76
- Evidence: The editor's only action is upsertValueBand, and app/admin/beacon/actions.ts:222 to 223 only updates or inserts. No code in app, components or lib deletes from beacon_value_bands. lib/calculate-beacon-values.ts:186 prefers the format's own row: `const row = exact ?? global;`.
- How checked: code trace only
- Proposed fix: Add a deleteValueBand admin action that refuses rows with no format, and a Remove override button on format rows with a spoken status and focus moved to a sensible place.
- What the fix could break: Removing an override changes that format's values at the next rebuild, so the button should ask for confirmation.
- Needs database change: no
- Effort: small
- Confidence: high, every use of the table in the app code was searched for

### Z01-2-WIR-08
- Category: Wiring
- Severity: Suggestion
- Title: Four leftover pieces of code are not used by the site
- What is wrong: Three functions and one type re-export have no user outside tests. They do no harm to visitors, but they mislead anyone changing this code. One of them looks like the check for stuck jobs, while the real check is written separately.
- Location: lib/source.ts:99, components/format-name-text.tsx:34, lib/cron-health.ts:288, components/admin/rankings-review.tsx:204
- Evidence: getDefaultSourceSlug appears only where it is declared. accessibleFormatName and isStaleRunning are used only in their test files; closeAbandonedRuns compares against STALE_RUNNING_MS itself at lib/cron-health.ts:496. rankings-review.tsx imports the Json type only to export it again, and its one importer takes RankingsReview and ReviewRow.
- How checked: code trace only
- Proposed fix: Delete getDefaultSourceSlug and the Json import and re-export. Delete the other two together with their test blocks.
- What the fix could break: Only the two test files that cover the unused functions, which need editing in the same change.
- Needs database change: no
- Effort: small
- Confidence: high, a name search across the repo found no other use

### Z01-2-WIR-09
- Category: Wiring
- Severity: Suggestion
- Title: The security rules and example settings still name Plausible, which the site does not use
- What is wrong: The security policy allows scripts and connections from Plausible analytics, and the example settings file lists a Plausible setting. No code loads Plausible or reads that setting. An allowed outside script source that is not needed makes the policy looser than it should be.
- Location: lib/security-headers.ts:71, lib/security-headers.ts:89, lib/security-headers.ts:93; .env.local.example:36
- Evidence: A search of app, components, lib and next.config.ts for "plausible" finds only these policy lines and unrelated uses of the English word. NEXT_PUBLIC_PLAUSIBLE_DOMAIN has no reader.
- How checked: code trace only
- Proposed fix: Remove https://plausible.io from script-src and connect-src, correct the comment, and remove the line from .env.local.example.
- What the fix could break: Nothing now. If Plausible is brought back, the two entries must be added again.
- Needs database change: no
- Effort: small
- Confidence: high, the search covered all app code

Outside my piece: nothing to report.
