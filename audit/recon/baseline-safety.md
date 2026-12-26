# Baseline safety: can typecheck, lint, tests and build run against this checkout?

Date: 2026-12-24. Method: static reading only. Nothing was run except git, grep, ls, one process listing, and read-only inline Node scripts that parsed source files to trace imports. .env.local was not read.

## Verdict

- npm run typecheck: safe, run as is.
- npm run lint: safe, run as is.
- npm test --silent: safe, run as is. Do not pass --env-file and do not load .env.local into the shell first.
- npm run build: safe, run as is, with no dev server running. It reads production. No write is called at build time.

Suggested order: typecheck, lint, test, build, one at a time. tsconfig.json line 21 includes .next/types, so a typecheck running while a build rewrites .next can fail for no real reason.

## 1. Lifecycle scripts and config

- package.json lines 8 to 94 define no preinstall, postinstall, prepare, prebuild, postbuild, pretest or posttest. The four commands are plain: lines 11 (next build), 13 (eslint . --max-warnings 0), 14 (tsc --noEmit), 15 (vitest run).
- None of the four passes --env-file. The database scripts do (tsx --env-file=.env.local), and none of them is chained to these four.
- No .npmrc is tracked in the repo.
- next.config.ts has only headers, redirects, image hosts, file tracing and one forwarded key (SUPABASE_PUBLISHABLE_KEY, lines 87 to 89). It has no webpack hook, plugin or build-time call. Line 69 turns off lint during the build.
- There is no instrumentation.ts, so no register hook. instrumentation-client.ts runs only in a browser (line 74 checks for window).
- eslint.config.mjs has no --fix and no cache. The local plugin is scripts/eslint/ffbeacon-plugin.mjs.
- tsc writes tsconfig.tsbuildinfo (incremental, tsconfig.json line 15). It is gitignored.

## 2. Tests

Config
- vitest.config.ts loads no env file: no loadEnv, envDir, envPrefix or dotenv. The one setup file, test/setup.ts, only clears an in-memory cache.
- dotenv is not a dependency and no test calls loadEnvFile. lib/indexnow.test.ts line 163 also records that vitest does not import .env.local.
- Vite's default exposes only names starting with VITE_, and no tracked file under lib, app, components, scripts or test refers to one. This is from knowledge of Vite, not from reading its source.
- The names (not values) of this shell's environment variables were listed. None is a Supabase, Stripe, Resend, Discord, X, Anthropic, IndexNow or cron variable.

Why the database and paid services are out of reach
- lib/supabase/server.ts lines 34 to 36, 66 to 68 and 88 to 90 take the URL and key only from process.env. There is no hardcoded fallback, so an unmocked client has no URL to call.
- Email: lib/email/send.ts lines 73 to 79 return "skipped" with no RESEND_API_KEY.
- Stripe, Discord membership and stats, X and IndexNow all read their key from process.env (lib/stripe/client.ts line 65, lib/discord-membership.ts line 79, lib/discord-stats.ts line 50, lib/x.ts line 112, lib/indexnow.ts line 104).
- No test uses child_process, and no test writes files.

Tests that set credentials (all fake)
- Fake Supabase URL and secret with fetch stubbed: lib/account-tracking/league-activity, reader-access, record and suspension, lib/league-view-alerts, lib/league-view-gate (all .test.ts).
- Fake Supabase secret with no URL: app/api/og/blueprint/[league_id]/[roster_id]/card.gate.test.ts, app/leagues/[league_id]/game-plan/locked.test.tsx, lib/membership/share-picture-token.test.ts.
- app/auth/signout/route.test.ts sets a fake URL and mocks the Supabase module (line 7).
- lib/security/security-headers.test.ts line 35 sets the REAL project URL, to check the security header text. It sets no key.
- Fake Stripe keys with fetch stubbed: app/actions/membership-manage, lib/commerce/stripe, lib/donate/stripe, lib/membership/stripe, lib/membership/chargeback-hold, lib/stripe/client.
- lib/membership/maintenance.test.ts line 149 sets a made-up sk_live_ key. It mocks the Stripe client, email, orders and Supabase modules (lines 26 to 54).

Real clients
- lib/live-week.test.ts lines 91 to 100 builds real Supabase clients for localhost:54321 and 54322, but the reads are mocked, so no request is expected.

Tests that are not fully mocked at import level
- There are 1,030 test files. I did not read each one. I traced imports from every test, stopping at modules it mocks, and set aside the ones that stub fetch.
- What is left can import a networking module without mocking it: 86 files reach lib/sleeper.ts, 126 reach lib/supabase/server.ts, 44 reach lib/stripe/client.ts, 36 reach lib/email/send.ts. Smaller groups reach lib/og/assets.ts (5), lib/nfl-odds.ts (6), lib/sync-dynastyprocess.ts (3), lib/sync-rookie-adp.ts (3), lib/ktc-fetch.ts (2), lib/x.ts (2), lib/league-sync-wake.ts (2), and one each for lib/discord.ts, lib/discord-poll-voters.ts, lib/discord-membership.ts, lib/nfl-weather.ts and lib/long-shot/history/sync.ts.
- Reaching a module is not calling it. Many of these files have no mocks at all because they test pure helpers.
- Remaining risk: if one of them does make a call, the hosts that need no key are public data sources (Sleeper, KTC, DynastyProcess, weather, Wikidata). That would be a public read, with no production write possible.
- I found no test gated on an env var (no skipIf or runIf). lib/indexnow.test.ts line 184 only adds a check when INDEXNOW_KEY is set.

## 3. Build

What the build runs
- The root layout awaits a cookie (app/layout.tsx line 182, lib/edition-server.ts line 11), so every page is dynamic. A build may start a page, then stop at the cookie read.
- The existing .next/prerender-manifest.json, from a build finished today at 14:30, lists exactly ten prerendered routes, all handlers: manifest.webmanifest, robots.txt, sitemap.xml, sitemaps/core.xml, sitemaps/articles.xml, sitemaps/players.xml, llms.txt, llms-full.txt, brief/rss.xml, brief/relays.xml. No page is in it.
- API route handlers do not run during a build unless they opt in. next/dist/export/routes/app-route.js line 82 returns before calling the handler, and is-static-gen-enabled.js line 12 lists the opt-ins. No file under app/api exports revalidate or generateStaticParams, and every cron route is force-dynamic.
- Middleware does not run during a build.

Pages with no force-dynamic on themselves or a parent layout, so the build may start them (26)
- about, author/michael, contact, donate, editorial-policy, games, guides, guides/dynasty-rookie-draft, guides/fantasy-football-terms, join, login, plus, plus/example, privacy, rankings/idp, reset-password, terms, tools, brief/editions, brief/[slug], brief/relay/[slug], and the five brief feed pages (index, category, player, tag, team).

Write code in the import graph of those pages, the ten handlers and the root layout
- I searched the graph for insert, upsert, update, delete, rpc, after(), POST requests, AI calls and file writes. Server actions and client components were left out, because rendering does not call the first and the second write only from a browser.
- Handlers: the only write in reach is saveMembershipSettings (lib/membership/settings.ts line 84), an admin save. The handlers use the loaders.
- lib/site-layout/settings.ts lines 167 and 178, lib/power-pulse/settings.ts line 75 and lib/commerce/settings.ts line 153: admin save functions. Would not fire.
- lib/commerce/orders.ts, products.ts, coupons.ts, customers.ts, lib/membership/grants.ts, perk-codes.ts, events.ts, notify.ts, stripe.ts and lib/email/send.ts: imported through lib/membership/ad-state.ts and components/membership/plus-page-data.ts. I read both files and they call only loaders. Would not fire.
- lib/league-maintenance.ts, lib/league-removal.ts, lib/account-tracking/store.ts and league-activity.ts: app/privacy/page.tsx lines 6 to 8 import only retention and limit constants. Would not fire.
- lib/nav-viewer.ts line 75, lib/account-tracking/reader-access.ts line 30 and lib/league-reader.ts line 191: after() work that depends on a signed-in user id. A build has no session. Request only.
- brief/[slug]: generateStaticParams (lines 75 to 79) reads published slugs from production. No write found anywhere in its graph.
- No IndexNow, AI, Discord or X call, league sync or cron is reachable. lib/sleeper.ts is importable from 13 entries, so a public Sleeper read is possible.
- No module in app, lib or components makes a database or network call at import time, by a search for top-level await, void, client and fetch statements.

Limit of this check: it matches code patterns and import paths. I read the two membership loaders in full, not every function on every path.

## 4. Env vars and the .next folder

- The build needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY, which next build loads from .env.local by itself. I did not read that file. Today's finished build is the evidence that they are present.
- next/font/google (app/layout.tsx line 3) may need internet access to fetch fonts.
- The build overwrites .next, which a running next dev also uses. A process listing showed no node.exe at the time of the check. Check again before building.
- .next, next-env.d.ts and tsconfig.tsbuildinfo are gitignored, so the build should leave no tracked changes.
- next build may send Vercel's anonymous usage telemetry. That is outside the "unsafe" list. Set NEXT_TELEMETRY_DISABLED=1 to turn it off.
- Do not follow the build with next start. Serving pages runs the request-time writes that the build does not.

## 5. Commands

- npm run typecheck
- npm run lint
- npm test --silent
- npm run build

## Side finding for the audit (not a safety issue)

app/brief/[slug]/page.tsx lines 54 to 78 say articles are statically rendered and served from the edge cache. The manifest shows none are, because the root layout reads a cookie. The stated speed benefit is not happening, and the build still reads the slug list.
