import path from "node:path";
import type { NextConfig } from "next";
import { securityHeadersForNextConfig } from "./lib/security-headers";
import { HTML_LIMITED_BOTS } from "./lib/seo/html-limited-bots";

// next/font/google reads the site fonts from the project instead of asking
// Google during the build. The reason is in the file itself. Next made this
// variable for its own tests; a version that drops it goes back to asking Google.
process.env.NEXT_FONT_GOOGLE_MOCKED_RESPONSES = path.join(
  process.cwd(),
  "assets/site-fonts/responses.cjs",
);

/**
 * Beacon Brief slugs that no longer resolve and have no Relay carrying the same
 * report, all sent to the homepage with a 301.
 *
 * Every one was removed on 2026-07-30 as news with no fantasy bearing
 * (docs/beacon-brief/beacon-brief-removals-2026-07-30.md). The relays table was
 * searched for each on 2026-10-09 and none has a published Relay.
 *
 * laremy-tunsil-torn-triceps-commanders and hunter-henry-patriots-extension are
 * deliberately absent: each has a published Relay for the same report and gets
 * its own entry in redirects() below.
 *
 * Nothing here should ever come back as a published slug. If one does, delete
 * its line: a redirect would shadow the article and the article would never be
 * reachable.
 */
const RETIRED_BRIEF_SLUGS = [
  // Deaths and illness of people with no active NFL role.
  "chris-johnson-als-diagnosis",
  "bills-legend-jim-kelly-stroke-reveal",
  "saints-lb-keith-mitchell-passes-away",
  "rams-legend-leroy-irvin-dies-68",
  "texans-co-founder-janice-mcnair-passes-away-89",
  "remembering-joe-delaney-42-years",
  "doug-martin-parents-wrongful-death-lawsuit-oakland",
  // Ceremonial honors and tributes.
  "adrian-peterson-vikings-ring-of-honor",
  "chris-johnson-titans-ring-of-honor-2026-season-opener",
  "commanders-tribute-john-riggins-schefter",
  "commanders-retire-john-riggins-44-jersey-week-9-rams",
  "eagles-lurie-stuart-scott-enspire-award-autism",
  "bills-oj-simpson-not-honored-new-highmark-stadium",
  // Uniforms and stadiums.
  "bengals-white-bengal-uniforms-snf-steelers-week-10",
  "chiefs-new-stadium-renderings-2031",
  // League business, ownership, finance, calendar.
  "packers-record-revenue-2025-financial-report-leadership-change",
  "seahawks-sale-vinod-khosla-9-billion-record",
  "2027-nfl-draft-washington-dc-dates",
  "super-bowl-lxii-date-february-13-2028-atlanta",
  "nfl-tmrw-sports-pro-flag-football-league-venue-renderings",
  // Broadcast and media careers.
  "chase-daniel-espn-multi-year-extension-sec-nation-nfl-studio",
  "tony-romo-arrested-owi-milwaukee",
  // Non-player staff with no scheme or usage change.
  "browns-hire-ryan-grigson-senior-football-advisor-chris-cooper-promoted",
  "jaguars-promote-waldron-farwell-title-designations",
  "cardinals-ryan-gold-suspended-indefinitely-gambling-policy",
  "nfl-suspends-cardinals-ryan-gold-gambling",
  "titans-scout-blaise-taylor-guilty-murder",
  "myron-rolle-nflpa-strategic-advisory-player-brain-health",
  "gerald-alexander-vikings-suspension",
  // Off-field personal items with no availability impact.
  "caleb-williams-iceman-trademark-refused",
  // Wrong sport: a basketball recruit.
  "marcus-spears-jr-commits-texas-reclassifies-2026",
] as const;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // `npm run lint` (eslint.config.mjs) is the lint gate, run beside typecheck
  // and the tests before a change is done. The build does not repeat it: a
  // deploy should never fail on a lint rule, and Next 16 removes build-time
  // linting anyway.
  eslint: { ignoreDuringBuilds: true },
  // Which user agents get the page's metadata inside <head> instead of streamed
  // into the body after the first flush. Next's default leaves out Googlebot and
  // every answer-engine crawler; see lib/seo/html-limited-bots.ts for the
  // measurement and the reasoning (plan finding A02).
  htmlLimitedBots: HTML_LIMITED_BOTS,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "sleepercdn.com" },
      { protocol: "https", hostname: "cilvpyivysjxpxbudkfa.supabase.co" },
    ],
  },
  // Forward the Supabase publishable key into the client bundle without
  // requiring a NEXT_PUBLIC_ prefix in .env.local. The publishable key is
  // SAFE to expose to the browser by design (it's Supabase's modern
  // equivalent of the anon key, protected at the database layer by RLS).
  // We deliberately do NOT forward SUPABASE_SECRET_KEY here; it must stay
  // server-side only.
  env: {
    SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
  },
  typedRoutes: false,
  // THE SHARE-IMAGE FONTS HAVE TO BE TRACED EXPLICITLY.
  //
  // lib/og/assets.ts reads the Schibsted Grotesk, Big Shoulders and Martian
  // Mono TTFs off disk at module load, because
  // satori cannot decode the woff2 files next/font ships. A runtime
  // `readFileSync` is invisible to Vercel's file tracer, which follows imports,
  // so without this the fonts exist in development and are missing in
  // production: every generated image would fall back to whatever face satori
  // finds, or fail outright. The beacon mark is read from public/, which is
  // deployed as static output, but it is listed too so one entry covers every
  // file that module opens.
  outputFileTracingIncludes: {
    "/api/og/**": ["./assets/og-fonts/**", "./public/img/ff-beacon-mark-96.png"],
    // The private draft picture a member copies: the same module, outside /api/og.
    "/mock-draft/*/results/image": ["./assets/og-fonts/**", "./public/img/ff-beacon-mark-96.png"],
    // The Brief desk bundle reads the reference edition off disk
    // (lib/brief-desk/bundle.ts readExample, data/beacon-brief/examples/), a
    // runtime readFileSync the tracer cannot follow, same as the fonts above.
    // Without this the run gets example: null in production and matches
    // nothing.
    "/api/brief-desk/bundle": ["./data/beacon-brief/examples/*.json"],
  },
  // Global security response headers (FFB-SEC-005). Applied to every route.
  // CSP ships in Report-Only mode; see lib/security-headers.ts for the path to
  // enforcement. Vercel additionally injects HSTS on production domains.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeadersForNextConfig(),
      },
      // The logo and the other fixed pictures: kept a day by the browser, then
      // served while it checks for a new one. Not immutable, because a file
      // keeps its name when the picture changes.
      {
        source: "/img/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
    ];
  },
  // The League Sync tool was renamed to League Pulse. Keep old shared links
  // and bookmarks working by redirecting the legacy path to the new one.
  async redirects() {
    return [
      // Ask BEAM was removed. Its old page lands on the tools index.
      {
        source: "/tools/ask-beam",
        destination: "/tools",
        permanent: true,
      },
      // Team Blueprint became Game Plan. The query string is carried over.
      {
        source: "/leagues/:league_id/blueprint",
        destination: "/leagues/:league_id/game-plan",
        permanent: true,
      },
      {
        source: "/leagues/:league_id/blueprint/:path*",
        destination: "/leagues/:league_id/game-plan/:path*",
        permanent: true,
      },
      {
        source: "/tools/league-sync",
        destination: "/tools/league-pulse",
        permanent: true,
      },
      // The public profile editor was removed. Sent emails link both of its old
      // addresses, so they land on the signed-in home.
      {
        source: "/my-beacon/signal",
        destination: "/my-beacon",
        permanent: true,
      },
      {
        source: "/my-beacon/signal/:path*",
        destination: "/my-beacon",
        permanent: true,
      },
      {
        source: "/my-beacon/beacon-profile",
        destination: "/my-beacon",
        permanent: true,
      },
      {
        source: "/my-beacon/beacon-profile/:path*",
        destination: "/my-beacon",
        permanent: true,
      },
      // /dashboard was removed when My Beacon replaced it (commit acaaafe). Its
      // content, the saved Sleeper username and the league list, moved to
      // /my-beacon/sleeper-leagues. Kept as a permanent 308 forever so an old
      // bookmark still lands.
      {
        source: "/dashboard",
        destination: "/my-beacon/sleeper-leagues",
        permanent: true,
      },
      // Trade Finder inside a league became Trade Ideas: the same suggestion
      // engine, plus a builder for a deal nobody suggested. Kept as a permanent
      // 308 in the routing layer so shared links, the Copy link button's older
      // output, and anything already pasted into a league chat keep working
      // without ever rendering the old path.
      {
        source: "/leagues/:league_id/trade-finder",
        destination: "/leagues/:league_id/trade-ideas",
        permanent: true,
      },
      // Schedules inside a league became Matchups, the word Sleeper and Yahoo
      // use for the same screen. Two explicit entries, like the trade-calculator
      // pair below: the second keeps single-matchup links working, and those
      // are the ones the Discord relay and the activity writeups have already
      // posted into league chats. The query string (view, week, roster) is
      // carried across by Next without being named here.
      {
        source: "/leagues/:league_id/schedules",
        destination: "/leagues/:league_id/matchups",
        permanent: true,
      },
      {
        source: "/leagues/:league_id/schedules/:week/:roster_id",
        destination: "/leagues/:league_id/matchups/:week/:roster_id",
        permanent: true,
      },
      // Signal Check became the trade calculator: same tool, the slug now
      // matches the label already shipping in the nav and footer, and it is
      // the head term readers search for. Two explicit entries rather than a
      // :path* catch-all, matching the trade-finder precedent above, so a
      // future child route under the old path is a deliberate decision rather
      // than a silent forward. Share links to a graded trade live in Discord
      // messages and group chats indefinitely; the second entry is what keeps
      // those working.
      {
        source: "/tools/signal-check",
        destination: "/tools/trade-calculator",
        permanent: true,
      },
      {
        source: "/tools/signal-check/v/:shareId",
        destination: "/tools/trade-calculator/v/:shareId",
        permanent: true,
      },
      // Beacon Breakdown became Who Should I Start: same start/sit tool, the
      // new slug carries the head search term ("who should i start") the
      // owner confirmed for it rather than a brand-only name. Next.js
      // preserves the query string on a redirect by default, so an old
      // ?a=&b= link lands on the new page where that alias still works. Kept
      // as a permanent 308 forever, like the trade-calculator entries above:
      // the Copy link button published this path and it is already sitting
      // in shared links.
      {
        source: "/tools/beacon-breakdown",
        destination: "/tools/who-should-i-start",
        permanent: true,
      },
      // The activity log stopped being a route of its own. It rendered the
      // same panel, from the same loader, that the league overview already
      // carries; the team filter the page added now lives on the panel, so the
      // page was a second URL for one filter. Kept as a permanent 308 forever
      // for the same reason as the trade-finder entry above: the Copy link
      // button published this path, and links to it are already sitting in
      // league chats.
      //
      // The destination is the overview itself rather than an anchor on it. A
      // fragment is a client-side concept: it is never sent to the server, so
      // Next cannot append one here, and pretending otherwise in a redirect
      // rule would just be a lie in a comment.
      {
        source: "/leagues/:league_id/activity",
        destination: "/leagues/:league_id",
        permanent: true,
      },
      // Four sets of Beacon Brief duplicates were merged into one canonical
      // article each (migration 0151). Each pair covered the identical news
      // event and published seconds apart, because the follow-up matcher in
      // lib/beacon-brief/curate.ts cannot see a sibling article that has not
      // finished writing yet when both source posts arrive in one poll window.
      //
      // The merged article carries every fact from both, so the retired slug is
      // a permanent move rather than a deletion. These belong in the routing
      // layer because they emit a real permanent 3xx before any render. Note
      // that `permanent: true` sends 308, which Google treats the same as a
      // 301.
      //
      // The retired rows are status 'archived', so they are already out of the
      // sitemap and the public feed. The redirect is what preserves any link
      // equity and any external link that already points at the old URL.
      //
      // The surviving articles here and in the blocks below were archived later,
      // on 2026-09-17, so each entry names the survivor's Relay. A destination
      // of /brief/<slug> would take two hops.
      //
      // The Ryan Gold pair that used to sit here is gone. Both of its articles
      // were removed on 2026-07-30 as front-office news with no fantasy bearing
      // (docs/beacon-brief/beacon-brief-removals-2026-07-30.md), which left the redirect
      // pointing at a deleted page. A permanent redirect to a 404 is worse for
      // both readers and crawlers than the 404 itself, so the pair came out with
      // the articles. Both slugs now land in RETIRED_BRIEF_SLUGS below, which
      // sends them to the homepage rather than to a page that is not there.
      {
        source: "/brief/jacoby-brissett-new-deal-cardinals-2026-starter",
        destination: "/brief/relay/cardinals-jacoby-new-deal",
        permanent: true,
      },
      {
        source:
          "/brief/kyle-shanahan-car-accident-chris-foerster-49ers-training-camp",
        destination:
          "/brief/relay/kyle-shanahan-injured-car-accident-49ers-training-camp",
        permanent: true,
      },
      {
        source: "/brief/geno-smith-case-inactive-no-charges",
        destination:
          "/brief/relay/geno-smith-case-inactive-no-charges",
        permanent: true,
      },
      // The 2026-08 duplicate incident (migrations 0177 and 0178). Twenty-five
      // slugs retired into eleven articles.
      //
      // Same shape as the 0151 pairs above, at a different scale and from a
      // different cause. Migration 0169 set the never-merge floor at relevance
      // tier 3, which is the tier the classifier gives every post about a current
      // player, so merging stopped entirely: one Jonathan Taylor contract became
      // six articles, one Jalon Walker ACL became five. Migration 0177 replaced
      // that judgment call with a deterministic event key; 0178 merged what had
      // already published.
      //
      // The survivors were rewritten by hand for 0178 and carry every fact worth
      // keeping from the whole cluster, so each retired slug is a permanent move
      // rather than a deletion.
      {
        source: "/brief/jonathan-taylor-colts-extension-a38a2",
        destination: "/brief/relay/jonathan-taylor-contract-extension-colts",
        permanent: true,
      },
      {
        source: "/brief/jonathan-taylor-colts-extension-e6a73",
        destination: "/brief/relay/jonathan-taylor-contract-extension-colts",
        permanent: true,
      },
      {
        source: "/brief/jonathan-taylor-colts-extension-65193",
        destination: "/brief/relay/jonathan-taylor-contract-extension-colts",
        permanent: true,
      },
      {
        source: "/brief/jonathan-taylor-colts-extension-4219a",
        destination: "/brief/relay/jonathan-taylor-contract-extension-colts",
        permanent: true,
      },
      {
        source: "/brief/jonathan-taylor-alec-pierce-colts-extensions",
        destination: "/brief/relay/jonathan-taylor-contract-extension-colts",
        permanent: true,
      },
      {
        source: "/brief/jahmyr-gibbs-record-rb-contract-lions",
        destination: "/brief/relay/jahmyr-gibbs-contract-running-back-highest-paid",
        permanent: true,
      },
      {
        source: "/brief/jahmyr-gibbs-record-extension-lions",
        destination: "/brief/relay/jahmyr-gibbs-contract-running-back-highest-paid",
        permanent: true,
      },
      {
        source: "/brief/jahmyr-gibbs-record-rb-contract-lions-11d5c",
        destination: "/brief/relay/jahmyr-gibbs-contract-running-back-highest-paid",
        permanent: true,
      },
      {
        source: "/brief/jahmyr-gibbs-extension-lions-66e1d",
        destination: "/brief/relay/jahmyr-gibbs-contract-running-back-highest-paid",
        permanent: true,
      },
      {
        source: "/brief/jahmyr-gibbs-contract-extension",
        destination: "/brief/relay/jahmyr-gibbs-contract-running-back-highest-paid",
        permanent: true,
      },
      {
        source: "/brief/bijan-robinson-contract-extension",
        destination: "/brief/relay/bijan-robinson-falcons-extension-75-million",
        permanent: true,
      },
      {
        source: "/brief/bijan-robinson-deal-gibbs-taylor",
        destination: "/brief/relay/bijan-robinson-deal-gibbs-taylor-contracts",
        permanent: true,
      },
      {
        source: "/brief/jalon-walker-injury-falcons-camp",
        destination: "/brief/relay/jalon-walker-injury-falcons-training-camp",
        permanent: true,
      },
      {
        source: "/brief/jalon-walker-acl-injury-falcons",
        destination: "/brief/relay/jalon-walker-injury-falcons-training-camp",
        permanent: true,
      },
      {
        source: "/brief/jalon-walker-torn-acl",
        destination: "/brief/relay/jalon-walker-injury-falcons-training-camp",
        permanent: true,
      },
      {
        source: "/brief/jalon-walker-acl-tear-2026",
        destination: "/brief/relay/jalon-walker-injury-falcons-training-camp",
        permanent: true,
      },
      {
        source: "/brief/stefon-diggs-commanders-signing",
        destination: "/brief/relay/stefon-diggs-signs-commanders-one-year-deal",
        permanent: true,
      },
      {
        source: "/brief/stefon-diggs-washington-commanders",
        destination: "/brief/relay/stefon-diggs-signs-commanders-one-year-deal",
        permanent: true,
      },
      {
        source: "/brief/stefon-diggs-signs-commanders-a909f",
        destination: "/brief/relay/stefon-diggs-signs-commanders-one-year-deal",
        permanent: true,
      },
      {
        source: "/brief/darnell-wright-bears-extension-431cc",
        destination: "/brief/relay/bears-darnell-wright-contract-extension",
        permanent: true,
      },
      {
        source: "/brief/darnell-wright-extension-bears",
        destination: "/brief/relay/bears-darnell-wright-contract-extension",
        permanent: true,
      },
      {
        source: "/brief/ocyrus-torrence-extension-bills-53b1b",
        destination: "/brief/relay/bills-extend-torrence-four-year-extension",
        permanent: true,
      },
      {
        source: "/brief/zay-flowers-ravens-extension-3f586",
        destination: "/brief/relay/zay-flowers-contract-extension-ravens",
        permanent: true,
      },
      {
        // The survivor slug was archived with no Relay behind it (the replayed
        // gates dropped the post), so the old target is a 404; the hub is the
        // nearest page that exists.
        source: "/brief/aaron-donald-rams-workout",
        destination: "/brief",
        permanent: true,
      },
      {
        source: "/brief/peter-skoronski-extension-titans-c6e5c",
        destination: "/brief/relay/skoronski-contract-extension-titans-100m",
        permanent: true,
      },
      // The three pairs the 2026-08 cleanup left behind, merged by hand in
      // migration 0203. Same shape as the block above: the survivor carries every
      // fact from both articles, so each retired slug is a move, not a deletion.
      {
        source: "/brief/peter-skoronski-titans-extension",
        destination: "/brief/relay/skoronski-contract-extension-titans-100m",
        permanent: true,
      },
      {
        source: "/brief/jedrick-wills-first-team-lt-bears",
        destination: "/brief/relay/wills-first-team-lt-reps-burden-stevenson-fall",
        permanent: true,
      },
      // Ja'Kobi Lane's two URLs were also spelled wrong. The writer returned a
      // slug containing U+043E, the Cyrillic small letter o, which is drawn like a
      // Latin o and is not one, so the old slugify split the name in half at it.
      // lib/beacon-brief/slug.ts folds lookalikes now; these move the two URLs
      // that were already published. The Michael Thomas article is a separate
      // story and was renamed rather than merged.
      {
        source: "/brief/jak-bi-lane-ravens-training-camp",
        destination: "/brief/relay/jakobi-lane-ravens-training-camp-star",
        permanent: true,
      },
      {
        source: "/brief/jakob-lane-ravens-training-camp",
        destination: "/brief/relay/jakobi-lane-ravens-training-camp-star",
        permanent: true,
      },
      {
        // Same as aaron-donald above: the survivor is archived with no Relay.
        source: "/brief/jak-bi-lane-michael-thomas-comparison-ravens",
        destination: "/brief",
        permanent: true,
      },
      // Signal Scout's leaderboards moved off their own route and into a
      // sidebar on the game page itself, so the standalone page is gone. Old
      // bookmarks and any indexed links land on the game page, which now
      // hosts the same three boards. Handled in the routing layer, so it emits
      // a real 308 rather than a soft client-side redirect.
      {
        source: "/games/signal-scout/leaderboards",
        destination: "/games/signal-scout",
        permanent: true,
      },
      // The 2026-07-30 removal list. Google Search Console was still reporting
      // these as 404s on 2026-10-09, so they now answer an explicit 301 rather
      // than the 308 `permanent: true` sends.
      //
      // A reader arriving on one of these is not lost, they are early: the
      // Discord posts announcing every removed article were deliberately left
      // in place (see the removals doc), so those links are still live in a
      // chat somewhere and will be for years. Landing them on the homepage is a
      // better answer than a dead end.
      //
      // What this is NOT is an attempt to keep the ranking. These articles were
      // deleted because they were not fantasy football, and Google is entitled
      // to treat a redirect to the homepage as a soft 404 and drop the URL,
      // which is the correct outcome. The redirect is for the person, not the
      // crawler.
      ...RETIRED_BRIEF_SLUGS.map((slug) => ({
        source: `/brief/${slug}`,
        destination: "/",
        statusCode: 301 as const,
      })),
      // The retired slugs that DO have a published Relay for the same report go
      // straight to it. The Tunsil entry used to point at the Commanders IR
      // article, which has since been archived itself and forwards to its own
      // Relay, so the old URL took two hops; this is one.
      {
        source: "/brief/laremy-tunsil-torn-triceps-commanders",
        destination: "/brief/relay/laremy-tunsil-torn-triceps-commanders",
        statusCode: 301,
      },
      {
        source: "/brief/hunter-henry-patriots-extension",
        destination: "/brief/relay/hunter-henry-patriots-extension",
        statusCode: 301,
      },
      // The share image of an archived article. The article itself already
      // forwards to its Relay through legacy_article_redirects, but the image
      // route has no such fallback and answers 404, which Search Console picked
      // up. An image URL goes to the Relay's own share image so anything that
      // embedded it still gets a picture of the same report.
      {
        source: "/api/og/brief/packers-kaleb-johnson-josh-jacobs-exempt",
        destination:
          "/api/og/relay/packers-jacobs-commissioners-exempt-johnson-traded-steelers-mccord-dolphins",
        statusCode: 301,
      },
    ];
  },
};

export default nextConfig;
