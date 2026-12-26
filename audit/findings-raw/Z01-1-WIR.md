Reviewed: 77 files, 15513 lines. Skipped: nothing.

### Z01-1-WIR-01
- Category: Wiring
- Severity: Medium
- Title: Canceling or failing "Connect Google" or "Connect Discord" lands a signed-in member on the sign-in page
- What is wrong: The return address for connecting an account is kept in a cookie. When the provider step comes back without a code, the callback sends the person to the sign-in page before it uses that cookie, so they get "That sign-in link was incomplete" and never return to the account page or learn why connecting failed. The cookie is also left in place for up to 10 minutes. A real sign-in through this callback in that time is treated as account linking, so it is missing from the admin sign-in record and from analytics.
- Location: app/auth/callback/route.ts:47, app/auth/callback/route.ts:50 (failed exchange has the same exit), app/auth/callback/route.ts:67, app/auth/callback/route.ts:95, app/auth/callback/route.ts:128, app/my-beacon/account/identity-manager.tsx:102, lib/auth/login-errors.ts:17
- Evidence: `if (!code) {` / `return NextResponse.redirect(`${origin}/login?error=missing_code`);` / `if (user && !cookieReturn) {`
- How checked: code trace only
- Proposed fix: In both failure exits, when the return cookie is present, redirect to that validated path with a fixed error code, clear the cookie, and show the matching sentence on the account page. Read the provider's error code only to pick from a fixed list.
- What the fix could break: Low risk. The account page needs to read and show the new code; ordinary sign-in failures must keep going to the sign-in page.
- Needs database change: no
- Effort: small
- Confidence: medium, the code path is certain, but that Supabase returns a canceled or refused link to this address with no code is from knowledge of the product and was not tested

### Z01-1-WIR-02
- Category: Wiring
- Severity: Medium
- Title: The active sessions list cannot recognize the current device when the sign-in cookie is split
- What is wrong: Supabase splits a long sign-in cookie into numbered parts, and the helper that finds the current session skips every numbered part. For those members no row is labeled "This device", and the current session is counted as another session. A member with one session is then told there is one other and offered a button to sign it out. The code comment accepts the missing label but does not mention the wrong count.
- Location: app/my-beacon/account/page.tsx:336, app/my-beacon/account/sessions-list.tsx:32, app/my-beacon/account/sessions-list.tsx:71, app/my-beacon/account/sessions-list.tsx:98, lib/supabase/auth-cookie.ts:64
- Evidence: `c.name.endsWith("-auth-token") &&` / `!c.name.includes(".") /* skip chunk suffixes like .0 */,` / `const otherCount = sessions.filter((s) => !s.is_current).length;`
- How checked: code trace only
- Proposed fix: Get the session id from the verified access token through the Supabase server client, or join the numbered parts in order before decoding. When the current session is still unknown, do not state a count of other sessions.
- What the fix could break: Little. It only affects the label and the count; signing out other sessions is a separate server action.
- Needs database change: no
- Effort: small
- Confidence: medium, the logic is certain and the installed library splits cookies past 3180 characters, but how many real members have a split cookie was not checked

### Z01-1-WIR-03
- Category: Wiring
- Severity: Low
- Title: The permalink on a hidden Relay in admin opens a "not found" page
- What is wrong: The admin Relays list and the edition review show a Permalink for every Relay whatever its status. The public page loads only published Relays and has a special message only for retracted ones, so a hidden Relay's link gives a 404. Relays held for review are hidden, so those are the ones an admin is most likely to click.
- Location: components/admin/brief-desk/relays-manager.tsx:416, components/admin/brief-desk/edition-review.tsx:149, app/brief/relay/[slug]/page.tsx:81, lib/relays/load.ts:352
- Evidence: `href={`/brief/relay/${relay.slug}`}` / `.eq("slug", slug).eq("status", "published").maybeSingle();` / `if (status === "retracted") {`
- How checked: code trace only
- Proposed fix: Show the link only for published and retracted Relays. For a hidden one show plain text saying it has no public page while hidden.
- What the fix could break: Nothing on the public site.
- Needs database change: no
- Effort: small
- Confidence: high, for the Relays list; whether a hidden Relay can appear in an edition review was not confirmed

### Z01-1-WIR-04
- Category: Wiring
- Severity: Low
- Title: "Open in Articles" in moderation does not open the article
- What is wrong: Three links on the moderation page tell the admin to open the named article, but all three go to the plain Articles list. That list shows the newest 50 and can be filtered only by status, category, player or team, not by title. An older article has to be hunted for and may not be on the page at all.
- Location: components/admin/beacon-brief/moderation-manager.tsx:182, components/admin/beacon-brief/moderation-manager.tsx:283, components/admin/beacon-brief/moderation-manager.tsx:489, app/admin/beacon-brief/articles/page.tsx:22, app/admin/beacon-brief/articles/page.tsx:87
- Evidence: `href="/admin/beacon-brief/articles"` / `searchParams: Promise<{ status?: string; category?: string; q?: string }>;` / `.limit(50);`
- How checked: code trace only
- Proposed fix: Let the Articles page accept an article slug in its address and list only that article, then add the slug (already on each moderation item) to the three links.
- What the fix could break: Little. The new filter must be left out when the address does not carry it.
- Needs database change: no
- Effort: small
- Confidence: high, both ends were read in full

### Z01-1-WIR-05
- Category: Wiring
- Severity: Low
- Title: A newly added BEAM nickname does not appear until the page is reloaded
- What is wrong: The list is copied into the page's own memory at load and is not updated after an add. The message tells the admin to reload by hand. Until then the new nickname cannot be paused or deleted.
- Location: components/admin/beam-aliases-manager.tsx:44, components/admin/beam-aliases-manager.tsx:71
- Evidence: `const [rows, setRows] = useState(initial);` / `text: "Added. Reload to see it in the list below.",`
- How checked: code trace only
- Proposed fix: Have the add action return the saved row and put it at the top of the list, then change the message to "Added."
- What the fix could break: Little. The returned row must have the same shape as the rows the page loads.
- Needs database change: no
- Effort: small
- Confidence: high, the message itself states the behavior

### Z01-1-WIR-06
- Category: Wiring
- Severity: Suggestion
- Title: The sign-in page still handles a "sent" address that nothing uses
- What is wrong: The sign-in form can open in its "check your email" state from a value in the page address. No code in the app creates such an address, and the code comment says so. A made-up link can therefore show "sent" for an email that was never sent.
- Location: app/login/login-form.tsx:56, app/login/page.tsx:23
- Evidence: `// Nothing in the app sets ?sent= today, so it is shown only when it is`
- How checked: code trace only
- Proposed fix: Remove the "sent" value from the page and the form, leaving the state the form sets itself after a real request.
- What the fix could break: Nothing found in the app, lib, components or emails folders links to it. An address saved outside the code cannot be ruled out.
- Needs database change: no
- Effort: small
- Confidence: high, a search of the code found no sender

Outside my piece
- Stale admin wording, not wiring: app/admin/system/accounts/page.tsx:105 says suspending an account closes league pages "and nothing else", but app/admin/system/accounts/actions.ts:24 and lib/account-tracking/reader-access.ts say it also blocks My Beacon and account tools.
- General bug: in components/admin/attachment-uploader.tsx:124, canceling the file picker after Retry leaves the retry target set, so the next new file goes to the old attachment row.
