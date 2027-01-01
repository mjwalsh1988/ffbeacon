MD-T052C review: findings only

Read from the code. Nothing was run in a browser and no database was used, so no load time was measured.

HIGH

None.

MEDIUM

M1. The setup page waits for a full player board per format before it draws.
- Where: app/mock-draft/new/page.tsx line 69; lib/mock-draft/pool-loader.ts lines 344 to 349.
- Wrong: on a cold process, readPoolAdpDate runs loadRankedBoard for every offered format. Each one reads the source, format, season, rankings, trends, pick values, steals and player values, plus one extra read for each ranked player missing from the newest value capture. The date uses none of the trends, pick values, steals or player values. Each format also reads the full ADP snapshot (a code comment in history-lookup.ts puts one key near 2,500 rows a night, so about 3 pages) and up to 90 days of history. Formats that share an ADP key, such as Superflex with and without TE premium, read the same snapshot twice. All of this starts only after the page data is in, and the page has no Suspense boundary, so the form waits for it.
- The reads are paged correctly. The problem is how many there are, and where they sit.
- Failure case: the first member after a deploy, or on a new server process, waits for every format's board to see one help sentence in step 4. The one hour memo is per process, so this repeats on each.
- Fix, two parts. (a) Do not block the page: return the dates from the existing /api/mock-draft/boards answer, which NewRoomForm already fetches after it draws, or from a small route beside it. Add a loading state that shows no sentence, so "did not load" is not shown while it waits. (b) Replace poolBoard in readPoolAdpDate with one rankings read for the format (FF Beacon source, newest season, week null, joined to players for position and Sleeper id), paged as board-loader does. Keep the same sample rule in adpDateOf, so setup and the room still give the same date. Read each ADP key's snapshot once.

M2. The prefilled form does not say what was left out.
- Where: components/mock-draft/setup/setup-form.tsx line 536; docs/mock-draft/design-spec.md lines 1524 to 1527.
- Wrong: "Filled in from that draft. Check each step before you create the room." does not name the settings that went back to their defaults, and "that draft" points at nothing on this page.
- Failure case: a draft with a custom lineup, computer picking off and rookie picks on is run again. The member hears that the form was filled from it and creates a room with the default lineup, computer picking on and no rookie picks.
- Fix: "Teams, rounds, format, clock and draft order are filled in from your last draft. The lineup, team order, computer picking, rookie picks, watching and chat are back to the usual settings." Update the spec and the test at setup-form.test.tsx line 467. If M3 is fixed by listing what was carried, build the first sentence from the prefill.

M3. A setting that was dropped is not mentioned.
- Where: lib/mock-draft/run-again.ts lines 39 to 50; setup-form.tsx lines 222 to 230 and 533 to 541.
- Wrong: any one valid value makes the prefill non-null, and the page then says the form was filled in from the draft. A value that was dropped falls back with no words.
- Failure case: the draft's format has since been taken off the list. "Run it again" opens with the member's saved format, or the default, under the sentence "Filled in from that draft."
- Fix: when the address has a format that is not offered, have readRunAgain return formatMissing: true and add "That draft's format is no longer offered, so check the format." Name only the settings that are in the prefill. Add a test with a good team count and an unknown format.

LOW

L1. The ADP date cache key has no source.
- Where: pool-loader.ts line 345.
- Wrong: the key is mock-draft-adp-date:{formatSlug}. Both sources are constants today (FF Beacon for the board, Sleeper for the ADP), so no wrong date can be served now. The brief asks for the source in the key.
- Fix: `mock-draft-adp-date:${FFBEACON_SOURCE_SLUG}:${MARKET_SOURCE}:${formatSlug}`.

L2. "Last changed" can be a date on which nothing changed.
- Where: pool-loader.ts lines 121 to 126 and 184 to 187. The rule is older than this task, but setup now shows it too.
- Wrong: when the sampled ADP has not moved in the 90 day window, or in all the history there is, the answer is the oldest date read.
- Failure case: a quiet market, or a source with only a few days of snapshots, reads "Last changed {first snapshot date}".
- Fix: return whether a different day was really found. When it was not, say "Has not changed since at least {date}."

L3. The failure sentence always blames the browser.
- Where: components/copy-image-button.tsx line 260.
- Wrong: the same words are said when the picture route answers 404 or 503, or passes the 20 second limit.
- Failure case: the route answers 503 "Try again" in Chrome, and the member is told their browser cannot do it.
- Fix: with linkFallback false, say "The picture could not be copied. Try again, or use another browser." Update the spec row and the test.

L4. The copy button tests cover one path of the new prop.
- Where: components/copy-image-button.test.tsx.
- Wrong: only a browser with no ClipboardItem is tested with the prop off. Not tested: clipboard.write refusing, and the picture request failing. With the prop at its default, copy-link-button.test.tsx covers the refused clipboard, but nothing covers the step that copies the link.
- Fix: add three cases. Prop off with write rejecting: writeText not called, no input, one status sentence. Prop off with fetch answering 503: the same. No prop and no ClipboardItem: writeText called with the address, and "Link copied".

L5. The link test does not pin every link.
- Where: lib/mock-draft/page-links.test.ts lines 9, 24 and 40 to 48.
- Wrong: it reads three folders only. Links built in lib/ are outside it: run-again.ts line 31, invite-links.ts line 24, listing.ts line 10 and nav-tree.ts line 84. In app/tools/mock-draft/my-drafts.tsx line 77 the "/results" part is inside a template expression, so the test sees only "/mock-draft/[x]" (my-drafts.test.tsx line 60 does cover that one). The pinned list is hand kept, so a new link into the results page is checked for existence but not pinned.
- No wrong link was found.
- Fix: add those four lib/ files to the sources, add rows for the ones that go to setup and the landing page, and compare the full set of files that link to "/mock-draft/[x]/results" and "/tools/mock-draft" with an expected list.

L6. The carried settings are lost when the sign-in has lapsed.
- Where: app/mock-draft/new/page.tsx line 56. The builder reported this.
- Failure case: a member presses "Run it again" after their session ends, signs in, and gets the plain form.
- Fix: read the five known keys from searchParams before the redirect and put them, encoded, in next. Copy no other key. Check that safeRedirectPath keeps the query.

CROSS-CHECK

- npx tsc --noEmit -p . : exit 0, no errors.
- npx vitest run on the listed folders, lib/site.test.ts and every guard.test.ts and naming.test.ts, default reporter with --silent: 175 files passed, 3528 tests passed, 8 skipped, 0 failed.
- npx eslint on the six folders: exit 0, no errors or warnings. The same on components/copy-image-button.tsx, components/share-strip.tsx and their tests, which are outside those folders.
- No failures, so there is no owner task to name.
- lib/mock-draft/zz-measure.test.ts does not exist, and no zz-measure file exists anywhere under lib/.
