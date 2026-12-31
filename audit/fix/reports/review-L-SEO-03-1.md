Review report: L-SEO-03-1 (2026-12-30)

Verdict: PASS WITH FIXES. 0 high, 0 medium, 3 low. All eleven issues are built; #509 has one gap at an exact page boundary, and three behavior changes have no test.

Findings

1. Low. lib/relays/load.ts, loadRelayFeed (both branches). #509 is not fully met when the page number is exactly one past the end and the total is a multiple of 30.
   PostgREST only answers PGRST103 when the offset is greater than the total. Checked on the live project against 2,319 published relays: offset 2,319 gives status 206 with an empty list and no error, offset 2,320 gives 416 with PGRST103.
   Failure case: a team with 60 reports, ?page=3. No error comes back, so problem is unset and the page says "Reports 60", "Page 3 of 2", then "Nothing here yet" and "There are no reports for this view yet". The hub's week view says "No reports match these filters in week N". That is the false statement the issue is about.
   Fix: after a good read, when from > 0, no rows came back and the count is above 0, return problem "out_of_range". Do it in the join branch and the plain branch, and add that case to components/beacon-brief/brief-feed-problem.test.ts. This does not conflict with the verifier's note, because a failed read still arrives as an error.

2. Low. app/waiver-wire/[week]/page.tsx (#1575). The redirect has no test. The brief asks for both forms to be tested because a wrong comparison is a redirect loop.
   Fix: add a page test that mocks permanentRedirect and notFound to throw, and asserts: "4" and "week-04" redirect to /waiver-wire/week-4; "week-4" does not redirect; pos, format and source are carried over and an unknown parameter is dropped; a week too far ahead in the "9" form calls notFound and not the redirect.

3. Low. app/tools/league-pulse/page.tsx and app/tools/free-agent-finder/page.tsx (#1152). The brief asks for a test of both cases, since a wrong condition would take the main League Pulse page out of search. None exists: app/seo-metadata.test.ts only checks that free-agent-finder has no line starting with "robots:", and nothing covers League Pulse.
   Fix: call generateMetadata on both pages. A username gives robots noindex, follow and no alternates. No username, an empty one and one of only spaces give the canonical and no robots key.

Confirmed

- #1149. Sitemap and page share rankedCutoffIso. Every position with ranked players is a non-defender position, so today no page is both listed and noindex, and none is ranked and missing. Live counts: 697 ranked (QB 101, RB 187, WR 215, TE 108, K 54, DEF 32), no ranked player without a slug, no ranked defender. 97 rookies are ranked and stay indexable; 64 skill position rookies on a team have no ranking and become noindex, which is the risk the brief states. A failed read returns null and leaves the page indexable. Rankings are readable by anon and authenticated, so row security cannot produce a false "no". The rankings writer upserts before it deletes. The added read is one indexed lookup per page view (5 buffers, 0.17 ms).
- #1574. The read is paged with range, ordered by the unique id, and throws on a failed page. memoTtl drops a rejected read, so a failure is said in words and not kept. One h1, h2 per position, real links named by player, min-h-11 rows, theme tokens, one column at 360 px with nothing hidden. About 700 links with prefetch off, an estimated 0.5 MB before compression, which is reasonable. Metadata, share card, sitemap entry, footer link and trail link are all present.
- #1151. The trail choice meets the brief together with #1574. The visible trail and the structured data are now the same, and "See the <format> rankings" is the way back to the board, 44 px high and built from the format on screen. The owner's note makes Players the middle step. The rewritten test is not weaker: it pins each step's address and forbids the old Rankings step.
- #1150. The nine page-level blocks are gone and the shared one covers those pages. /players takes the shared one, profiles keep their own.
- #1152. The rule reads only the address, before any lookup, so a failed, throttled or unknown lookup is still noindex.
- #1153. Heading, title and description name the format only when published; a failed read stays indexable. #1154. Same settings read as the sitemap, tested on, off and unread. /plus/example follows the same switch and is listed only while sales are on.
- #1575. The redirect is after the publishable check, the canonical form cannot loop, and no loading.tsx sits above the route, so it is a real 308.
- #1148 and #1576. 13 cards match 13 published guides, with a test. The new card's claims match the guide's sections.
- #509. All five brief pages pass the problem on, and the report count is hidden for both kinds.
- Tests: 26 files, 674 passed, 1 todo. tsc: clean. No guard test or allow list was touched for this unit.

Not checked

- No browser pass at 360 px and no build. Page weight is an estimate, not a measurement.
