Review L-SEO-04-1 (issues 1040, 1039, 1041, 1038, 1542)

Verdict: all five briefs are met. Three low findings, none blocking. No high, no medium.

Findings

1. Low, components/donate/donate-launcher.tsx (the "Try again" button and the trigger's onClick).
   - "Try again" removes itself when pressed (loadFailed goes false), and nothing moves focus first. Failure case: the form download fails, a keyboard or screen reader user presses Try again, and focus drops to the page body while the modal is open. The search dialog already handles the same case by focusing its field first.
   - A lazy component keeps a failed download for good, and the trigger's onClick clears loadFailed without making a new one. Failure case: the download fails, the reader closes the panel, the connection returns, they open it again, and the panel says "The donation form could not load." at once although the form can now be fetched (the hover preload may even have fetched it).
   - Fix: before the retry, move focus to an element that stays, for example the panel heading with tabIndex -1. On open, when the last attempt failed, create a new lazy component and raise attempt, as Try again does.

2. Low, components/site-search.tsx onInputKeyDown (about lines 250 to 262).
   - Arrow keys and Enter act on the flat result list even when the rows are not drawn. Failure case: the rows chunk is slow or failed, the reader types "trade", hears "Searching" or the failure sentence, presses Down then Enter, and is taken to a result that was never shown or announced (aria-activedescendant is not set in that state).
   - Before this change the rows were always in the first load, so this is new.
   - Fix: use hasResults ? flat.length : 0 as the count, and open on Enter only when hasResults is true.

3. Low, tests for changed behavior.
   - app/api/og/breakdown/[a]/[b]/route.test.tsx mocks sharePictureSettings but does not assert that its two slugs reach loadBreakdownPair. Removing them from the route, which is the #1040 bug, would leave the tests green. The start-sit test does assert this.
   - No test covers either failed-download path (donate, search), which the build report also says.
   - Fix: assert formatParam "site-format" and sourceParam "site-source" for an address that names neither. Add one donate test where the first import rejects and Try again loads the form, and one search test for finding 2.

Confirmed from the code
- 1040: both routes always pass a non-empty format and source, so resolveFormatSlug and resolveSourceSlug return at the address step and never read the account or cookie. Every input that changes the picture is in the address. The slot is still claimed after validation and before any read. The breakdown card still answers 503 no-store on a failed read. In start-sit, a league found in the address still sets the format through resolveLeagueContext; the address or site default is used only with no league or a coverage gap, as before. No route or opengraph-image file under app calls the preference resolvers directly.
- 1039: triggers, dialog shells, search field, shortcut, focus on open, focus return and the live region stay in the first load. The moved row code is unchanged. The donate wait has a 20rem minimum height. In the app and components folders, only the /donate page imports the donate form statically.
- 1041: ascent 0.9855 and descent 0.2145 read from the font file match the overrides at 69.5 percent. All three globals.css stacks and the Tailwind stack are updated. The three real fonts are unchanged and no color is involved.
- 1038: the membership map is still in process and keyed by the reader's own Discord id. "unknown" lasts one minute, definite answers 24 hours. An unknown answer shows the Join invitation, as before. The fallbacks are visibility hidden, so they cannot hold focus or be read. The 13 guides, the index and rankings-view no longer await Discord.
- 1542: the header covers /img only, whose 12 files are fixed logos, icons and one portrait, and it is not marked immutable.
- Ran 27 test files covering this unit: 237 passed. tsc: one error, lib/membership/stripe.test.ts line 521, outside this unit.

Notes, no action asked
- The build report says an unreadable source list gives a no-store card in both routes. That is true for breakdown. Start-sit draws its existing fallback card, which is stored for 60 seconds; that rule and its test predate this change.

Not checked
- No browser, screen reader or build run, so the bundle saving, the headline shift, the live /img header and the size match of the member and non-member invitations are unmeasured.
- The 0.4261 and 0.6135 average widths behind the 69.5 percent figure were not recomputed.
