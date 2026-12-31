Build report: L1-PRIVACY (L-PRIV-01-1, L-PRIV-02-1)

PER ISSUE

1107 built. app/privacy/page.tsx. Checked: profile page reads first_name, last_name, bio; tables user_bookmarks, user_draft_trackers, trade_suggestion_declines, trade_suggestion_saves, signal_check_analyses exist; a Signal Check is stored only when the reader saves it.
Added: "We also store what you add to your account. That covers the first name, last name and bio you type into your profile, the pages you bookmark, your draft tracker boards with their picks and team names, the trade ideas you save or decline, and the trade checks you save in the Signal Check trade calculator."

1108 built. app/privacy/page.tsx. Checked lib/discord-membership.ts: bot request with the Discord id, definitive answers held in memory 24 hours.
Changed: "We do not access your Google Drive, Gmail, calendar, contacts, any other Discord server, or any message content."
Added: "If your account is linked to Discord, some pages ask Discord whether you are in our server, by sending it your Discord user identifier, so that we can hide the invitations to join. We keep the answer in our server's memory for up to a day."
Changed (Google and Discord entry): "Discord additionally receives poll interactions you make in our server, and the membership check described in section 1. We also post write-ups of community leagues there."

1109 built. app/privacy/page.tsx. Checked lib/league-relay/load.ts and migration 0234 (league_relay_posts keeps the message). One community league is active. No promise to leave a league out (contact address only).
Added: "For leagues we pick as community leagues, we write up trades, waiver claims and matchups and post them in Discord. Each manager is named by their Sleeper username, or by team name where there is no username. We keep a copy of each post. Questions about these posts go to [legal contact email]."

1110 built. app/privacy/page.tsx. Lifetimes checked against the constants and every cookie write. Supabase: @supabase/ssr default maxAge is 400 days and nothing overrides it. Cookie names left out.
Replaced the first cookie paragraph with: "We use first-party cookies and similar browser storage. These are the cookies the site itself sets, what each one is for and how long it lasts." and this list:
- "Keeping you signed in, including the steps of signing in: set through our sign-in provider, Supabase. Removed when you sign out, and they can last up to 400 days."
- "Your day or night theme: one year after you choose it."
- "Your format and data source: one year after they were last saved."
- "Whether you allow Google Analytics, once you have used the checkbox: one year after your last visit."
- "Counting the votes of a guest in Would You Rather: one year."
- "Keeping track of a guest's rounds in Signal Scout: one year."
- "Keeping a ranking board you build without an account: 30 days."
- "Telling the next page to report a sign-in to Google Analytics: five minutes."
- "Returning you to your account page after you connect Google or Discord: ten minutes."
- "Finishing a sign-in from a link we emailed you: one hour."
- "Finishing a password reset: one hour for the code from the reset link, and 15 minutes for the note of which account the link was for."
- "Recording how a sign-up form was filled in: one day. It is set when you sign up with a password or ask for a sign-in link by email. It holds the new account's id, or for an emailed link a code made from your email address, with how long the form took and whether a hidden field was filled."
- "Remembering that you dismissed a notice about a policy change: one year."
Then: "Other browser storage holds interface choices, such as a minimized bookmarks bar. Some of it lasts until you close the tab, and the rest until you clear it."

1112 already done. No BEAM text in app/privacy, app/terms or lib/legal (case-insensitive grep, no hits).

1564 built. lib/legal/policy-notice.ts, components/policy-notice.tsx, components/policy-notice-slot.tsx, app/layout.tsx, both legal pages. A line under the header linking both pages, a Dismiss button (44 px), no live region, no focus on appearance. Server reads a one-year cookie, so no flash or shift. Design choices for review: the notice stops after 30 days; on dismiss, focus goes to #main because the button is removed. The old promise said "before they take effect", which this notice cannot do (it ships with the change), so the sentence was reworded on both pages.
Privacy: "When we do, we will update the "Effective" date at the top of this page. When a change matters, we also show a notice on the site for 30 days that links to this page. You can dismiss it."
Terms: "When a change matters, we also show a notice on the site for 30 days that links to this page. You can dismiss it."
Notice: "We changed our Privacy Policy and Terms of Service on December 30, 2026." Button "Dismiss", accessible name "Dismiss the policy change notice", region name "Policy change".
For a later change: set date and pages in lib/legal/policy-notice.ts.
Terms effective date moved to December 30, 2026 (test updated). Privacy was already dated December 30.

1111 built. app/privacy and app/terms. Editorial policy already uses conditional wording, unchanged.
Terms: "It is paid for by the person who runs it, by donations, and by the purchases and memberships described below. Advertising would be another source if it runs."
Privacy: "Most of FF Beacon is free to use, and if advertising runs it helps pay the hosting bill." / "To show advertising, if it runs, to help keep most of the site free." / "Google AdSense, which would serve any ads on the site." / "We would receive aggregate reporting from it (how many ads were shown and clicked), never a list of who saw them."
All third-party cookie and opt-out sentences kept. When ads start, change these back.

1114 built. New lib/visitor-hash-retention.ts, called nightly from app/api/cron/recalculate-derived (non-fatal): blanks signal_scout_rounds.ip_hash older than 30 days, deletes league_sync_attempts older than 30 days. Signal Scout activity counters are already pruned (lib/signal-scout/counter-retention.ts). would_you_rather_votes untouched and disclosed. No migration (0444 not used): plain service-role update and delete cover it.
Checked rows today: 30 hashed rounds (25 past 30 days), 1261 sync rows (1117 past). The first run after deploy clears those.
Replaced: "Rate-limit records that hold the hash of your IP address: most are deleted within about two days. Signal Scout's daily limit counts are deleted after about nine days. The hash saved with a guest's Signal Scout round is removed after about 30 days, and the record that limits league syncing is deleted about 30 days after your last sync. The hash saved with a guest's Would You Rather vote is kept with the vote, with no end date, because we count it to limit how many free votes one visitor gets. Limits counted against your account are deleted with it."

1113 no code change (verifier's version is a dashboard setting). The policy sentence about stripped usernames is true for this path only after the step below.

DASHBOARD STEP
Google Analytics > Admin > Data collection and modification > Data streams > the web stream > Redact data > URL query parameter keys: add next to the existing list and save. Check with "Test data redaction" using /login?next=%2Ftools%2Fleague-pulse%3Fusername%3Dexample

DATABASE STEP
None.

TESTS
Added lib/visitor-hash-retention.test.ts, components/policy-notice.test.tsx, one case in the cron route test; updated the terms date in lib/legal/membership-facts.test.ts. Related test files: 9 files, 62 tests pass; notice test 3 pass. npx tsc --noEmit and eslint on the changed files are clean. Not checked in a browser or with a screen reader. Build not run.

NOTICED, NOT FIXED
- The policy says Google is the only third party that sets cookies. With Vercel Bot Protection on, a Vercel challenge cookie may also be set; not verified.
- app/privacy/page.tsx and app/layout.tsx also carry edits by other builders (the failed donation payment sentence, a font comment). Left as they are.

Review fixes

RELEASE STEP
On the release day, set the date to the real release day in all of these together: lib/legal/policy-notice.ts, app/privacy/page.tsx, app/terms/page.tsx and lib/legal/membership-facts.test.ts. They all say December 30, 2026 now, and the 30 day notice counts from it. (Review finding 5, no code changed.)

Still open: review finding 6, no code changed. The GA "next" redaction under DASHBOARD STEP above is needed before the stripped-username sentence is true for /login?next=.

1. app/privacy/page.tsx. Changed: "Other browser storage holds interface choices, such as a minimized bookmarks bar, and work in progress, such as an unfinished draft tracker, a draft watchlist or your waiver budget. It also holds the id of a completed donation or order, so that we count it once in Google Analytics. Some of it lasts until you close the tab, and the rest until you clear it."
2. app/privacy/page.tsx. Added at the end of the bulk-account paragraph: "If we suspend an account or lift a suspension, we keep a history of it: the date, which admin did it and the reason given for the suspension." Added to the sign-in record item in section 6: "Any history of suspensions is kept for the same time." Ship with migration 0442.
3. app/privacy/page.tsx. Changed: "For leagues we pick as community leagues, we write up trades, waiver claims, free agent pickups and matchups and post them in Discord."
4. app/privacy/page.tsx. Added after the cookie list: "Some browsers remove some of these sooner."

Tests: one case added to lib/legal/membership-facts.test.ts; no old sentence was asserted anywhere. npx vitest run lib/legal: 18 pass. eslint on both changed files is clean. tsc has errors only in files not touched here (lib/membership/chargeback-hold.ts, lib/membership/maintenance.ts, lib/signal-scout/route-helpers.test.ts).
