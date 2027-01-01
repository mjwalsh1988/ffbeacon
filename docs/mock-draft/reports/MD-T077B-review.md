MD-T077B review: findings

No high findings. One medium, five low. DATE is the start date from the settings.

1. THE HARD RULE

No finding against it. How each place is built, from the code:
- Home strip and offer: per request (app/page.tsx:111, force-dynamic). loadHomeAd reads the switch in that request.
- Cockpit line: same page, inside Suspense, not cached.
- Member status panel: per request (app/my-beacon/layout.tsx:52, force-dynamic).
- Locked Game Plan: per request (game-plan/page.tsx:83, force-dynamic).
- /llms.txt: static, rebuilt hourly. The mock draft save calls revalidatePath for it (app/admin/mock-draft/actions.ts:24), actions.test.ts checks that, and the header lets no outside cache keep a copy.
- The switch has only React cache, which lasts one render. A failed read gives defaults with the feature off (settings-store.ts:36), and callers also catch a throw. None of these files uses unstable_cache or a cache tag, and none of their metadata names mock drafts.
- Limits: a change made by SQL skips the /llms.txt refresh. The separate mock-draft-boards switch and DATE sit in the membership settings, which each server remembers for up to a minute.

Each gate has an off, failing and on test, at the loader or the page. See L4 for one gap.

2. TRUTH AND COPY

M1. Medium. lib/llms/llms-txt.ts:155, app/llms.txt/route.ts:43. The link text is the only new sentence with no date state.
Failure: before DATE it lists "lets you use your own rankings in mock drafts" as something the paid membership gives, while every account has it today. This is the fault M3 of the earlier review fixed on /plus. The dated cost sentence is elsewhere in the file, but a reader or model quoting the link line gets it alone. If the settings read fails and this server has an older good copy, the cost sentence is dropped (strict read) and the link still makes the claim, stored for up to an hour. The board limit clause has the same two faults and predates this task. The double "and" is also hard to follow.
Fix: pass mockBoards ({ from } or null) in place of the mockBoardsSold boolean, and keep the mockDraftOn check. Use separate sentences:
- Always first: "The paid membership that opens the Game Plan for your Sleeper teams."
- From DATE, both sold: "Members also get more ranking boards and can use their own rankings in mock drafts."
- From DATE, only mock boards sold: "Members can also use their own rankings in mock drafts."
- From DATE, only board limits sold: "Members also get more ranking boards."
- Before DATE, both sold: "From DATE it also raises the limit on ranking boards, and you need it to use your own rankings in mock drafts."
- Before DATE, only mock boards sold: "From DATE you also need it to use your own rankings in mock drafts."
- Before DATE, only board limits sold: "From DATE it also raises the limit on ranking boards."
- Always last: "The page has the plans, prices and common questions" (no final period, as the other entries).
The longest version is 243 characters; the cap is 280. Say the mock draft and board parts only when membershipCost is not null, so a failed read says neither. Update settings-read-failure.test.ts:72 and test both sides of DATE.

L1. Low. components/membership/plus-home-strip.tsx:45, before DATE. "... is part of Beacon Plus too" is normally the first mention of Beacon Plus in this section, because the ranking board limit is off by default, so "too" refers to nothing yet. DATE is then repeated in the last line.
Fix: before DATE leave the sentence out of the paragraph, and make the last line: "Game Plan becomes part of Beacon Plus on DATE. From that date you also need Beacon Plus to use your own rankings, or a staff member's, in a mock draft." After DATE, keep the paragraph as it is.

L2. Low. Same file. Home is where a newcomer first meets "mock draft", and nothing explains it. Plan 12.18 asks for a plain explanation the first time. /plus has one.
Fix: when mockBoards is set, follow that sentence with "A mock draft is a practice draft that does not count."

The other sentences pass on both sides of DATE:
- "Your overall grade and mock drafts are free with an account." is true for both. It shows only from DATE. The grade is the free part of the locked page, and only the choice of a ranking board in a mock is paid. It stays true with the boards switch off.
- The cockpit sentences, the member panel sentences and the locked page sentence match the server rule.
- DATE always comes from programStart. No date is typed into code.
- "A staff member's" still needs at least one offered staff board (M5 of the earlier review, a launch check). I did not check the database.
- All of them pass the ASCII, American English, stock phrase and group of three checks.

3. CODE AND TESTS

L3. Low. lib/membership/ad-state.ts:71. The comment says null when "either cannot be read". That holds for the mock draft switch only. loadMembershipSettings does not throw on a failed read: it returns the last good copy, or defaults with the paywall started and boards premium, so loadMockBoards answers { from: null }. The test at ad-state.test.ts:297 uses a rejected load, which the real loader does not produce. The build report repeats the claim.
Effect today: none on home or the cockpit, since the defaults have sales off. The locked page shows the "from DATE" sentence beside a lock that uses the same fallback, so the two agree.
Fix: correct the comment ("a failed settings read follows the gate's own fallback") and make the test use that fallback.

L4. Low. lib/membership/ad-state.test.ts:288. With the switch on, the loadHomeAd test checks only mockDraft. If loadHomeAd always returned mockBoards: null, every test would pass and home would never sell the benefit.
Fix: set the clock to BEFORE and AFTER, and expect mockBoards { from: "February 1, 2027" } and { from: null }.

L5. Low. lib/membership/plus-page.ts:110. The comment calls mockBoardsSentence "The masthead's sentence", but five components now use it, and a change meant for /plus would change them all.
Fix: move it to lib/membership/copy.ts beside boardBenefitSentence, with a comment that says it is shared.

Layout: no finding. Each addition is text inside an existing paragraph. No heading, link, accessible name or breakpoint class changed, and nothing is hidden on a phone. The existing tests for these components keep their assertions.

CHECKS
- npx tsc --noEmit -p . : clean.
- npx eslint on ad-state.ts and its test, llms-txt.ts, app/llms.txt, app/my-beacon/membership, the game-plan tsx files and components/membership: clean.
- npx vitest run lib/membership lib/llms components/membership app/plus app/llms.txt app/my-beacon/membership game-plan home-read-failure components/cockpit app/admin/mock-draft guard.test naming.test: 103 files, 1865 tests passed.
- Not checked: a browser, a screen reader, the live site's caches, the database.
