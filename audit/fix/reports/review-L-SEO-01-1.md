Review: L-SEO-01-1 (#1138, #1141, #1571, #1139, #1140)

Verdict: approve, with 1 low finding. No high or medium findings.

Findings

1. Low. lib/llms/llms-txt.ts, the "Waiver wire" link (#1139).
   The description is "Weekly pickups with FAAB bids, and how waivers work". The verifier note
   on the brief says to word this link so it is true all year. Between seasons it is not:
   app/waiver-wire/page.tsx skips the board read, says "The weekly board is resting" and
   shows last season's best pickups.
   Failure case: an AI tool reads /llms.txt in March and tells a reader the page has this
   week's pickups with bids.
   Fix: "Waiver wire pickups, what they cost in FAAB, and how waivers work" (over 20
   characters, about 15 bytes longer, true in both halves of the year). The llms-full.txt
   section already covers the offseason and needs no change.

Confirmed from the code

- #1138: already fixed. app/brief/rss.xml/route.ts:77 throws on a read error.
  app/brief/relays.xml/route.ts:30-34 passes an error callback to loadRecentRelays and
  throws, so the shared loader still does not throw for the home page.
- #1141: the outer Suspense boundary is gone and the hero renders in place. notFound() runs
  first, there is no loading.tsx on the route or above it, and the tab section keeps its own
  boundary. The two reads the hero waits for do not throw on a failed read (loadTeamRow
  logs, settleRead wraps the finishes), so they cannot take the page down.
- #1571: noindex, follow while sales are off, indexable while on, and a failed read leaves the
  page indexable or on its last value. The sitemap uses the same switch and lists both
  pages. The live switch is on. The matching rule for /plus itself is #1154, which is in
  batch L-SEO-03-1, so it is not a gap in this unit.
- #1139: the three hub links and the waiver wire section are there. The Season Pulse and
  defender ranking descriptions match those pages.
- #1140: read-only query of legacy_article_redirects joined to relays: all 15 old
  destinations map to the Relay slug now in next.config.ts, and all 15 Relays are
  published. All 31 changed entries match.
- Tests: the sections.test.ts change follows the owner note. No guard test or allow list was
  touched.

Checks run

- vitest, lib/seo lib/sitemap lib/llms app/plus app/players: 10 files, 124 tests passed.
- vitest, app/plus lib/relays lib/page-og.test.ts: 13 files, 548 passed, 1 todo.
- npx tsc --noEmit -p .: no errors in this unit's files. It fails on two errors in another
  builder's file, lib/commerce/deliverables.test.ts lines 162 and 169 (upload_state is typed
  string where "pending" | "ready" is needed).

Not checked

- The player page in a browser with JavaScript off, and the change of loading message with a
  screen reader (the brief asks for that retest). The builder did not do these either.
