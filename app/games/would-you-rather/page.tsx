import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { after, userAgent } from "next/server";
import {
  BarChart3,
  Newspaper,
  Scale,
  Users,
  Wrench,
} from "lucide-react";
import { readerAccess } from "@/lib/account-tracking/reader-access";
import { pageShareMetadata } from "@/lib/page-og";
import { serializeJsonLd, webApplicationJsonLd } from "@/lib/json-ld";
import { createAdminClient } from "@/lib/supabase/server";
import { Panel } from "@/components/dashboard-panel";
import { LinkTile } from "@/components/link-tile";
import { PageBody } from "@/components/app-shell/page-body";
import { PageColumns } from "@/components/app-shell/page-columns";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { loadWouldYouRatherSettings } from "@/lib/would-you-rather/settings";
import {
  guestVotesRemaining,
  guestVotesUsed,
  readVoter,
  votedTradeKeys,
} from "@/lib/would-you-rather/identity";
import {
  loadRound,
  loadVotedTradeIds,
  markServed,
  selectTradeId,
} from "@/lib/would-you-rather/round";
import { countActivePool, growPool, POOL_LOW_WATER_MARK } from "@/lib/would-you-rather/pool";
import { claimPageSlot } from "@/lib/would-you-rather/route-helpers";
import { loadVoteTotal } from "@/lib/would-you-rather/vote-total";
import type { WyrErrorCode, WyrRound } from "@/lib/would-you-rather/types";
import { WouldYouRatherClient } from "./would-you-rather-client";
import { loadDecisionValuesNames } from "@/lib/decision-values-names";
import { WrittenSections } from "./written-sections";

const META_TITLE = "Would You Rather? Vote on Real Fantasy Trades";
const META_DESCRIPTION =
  "A real trade out of a real league, with the names taken off. Call the winner, then see how the room voted and what Signal Check says. Free to play.";

export const metadata: Metadata = {
  alternates: { canonical: "/games/would-you-rather" },
  title: META_TITLE,
  description: META_DESCRIPTION,
  ...pageShareMetadata({
    key: "would-you-rather",
    title: META_TITLE,
    description: META_DESCRIPTION,
    path: "/games/would-you-rather",
  }),
};

/**
 * Every render depends on who is asking (their remaining free votes, and which
 * trades they have already called), so there is nothing here a shared cache
 * could ever serve.
 */
export const dynamic = "force-dynamic";

/** How many pool rows the server tries before handing the client a blank. */
const BUILD_ATTEMPTS = 3;

/**
 * Would You Rather: the trade voting game.
 *
 * The server resolves the FIRST round so the page paints a playable board
 * rather than a spinner and a fetch. Every round after that comes from
 * /api/games/would-you-rather/next.
 *
 * WHAT CROSSES THE WIRE FROM HERE IS THE BOARD AND ONLY THE BOARD. `loadRound`
 * grades the trade, because the pool row has to be checked and the asset names
 * come out of the graded view, but only `loaded.round` is handed to the client
 * component. The verdict, the values and the tallies stay on the server and
 * arrive later in the vote response. Anything passed to a client component is
 * serialized into this page's flight payload, where a reader could read it out
 * of view-source, so the split is load-bearing rather than tidy.
 */
export default async function WouldYouRatherPage() {
  const admin = createAdminClient();
  const settings = await loadWouldYouRatherSettings(admin);

  const read = await readVoter();
  const unchecked = read === "unchecked";
  const voter = read === "unchecked" ? null : read;
  // An unchecked reader has a session the login service could not confirm, so
  // they are not offered guest play or a guest's allowance.
  const isAuthenticated = unchecked || voter?.kind === "user";

  let initialRound: WyrRound | null = null;
  let initialError: WyrErrorCode | null = null;
  let used = 0;
  let remaining: number | null = null;
  let poolSize = 0;
  let limiterFailed = false;
  // Started now so it runs beside the round load.
  const voteTotal = loadVoteTotal(admin);

  if (!settings.game_enabled) {
    initialError = "game_disabled";
  } else if ((await readerAccess()).state === "suspended") {
    // No round is built or served, and no guest stands in for the account.
    initialError = "suspended";
  } else if (unchecked) {
    initialError = "session_unchecked";
  } else if (!isAuthenticated && !settings.guest_play_enabled) {
    initialError = "guest_play_disabled";
  } else {
    // The page has no Request, so it counts against the cookie alone. That is
    // only ever a DISPLAY of the remaining allowance; the two routes derive the
    // actor properly and are what actually enforce it.
    used = await guestVotesUsed(admin, voter, null);
    remaining = isAuthenticated
      ? null
      : guestVotesRemaining(settings.guest_vote_limit, used);

    if (remaining === 0) {
      initialError = "guest_limit_reached";
    } else if (
      !(await claimPageSlot(() => {
        limiterFailed = true;
      }))
    ) {
      // The work below is what the next button is limited for. The client shows
      // a button that loads the trade. A limiter that failed is not a reader who
      // was too quick.
      initialError = limiterFailed ? "server_error" : "rate_limited";
    } else {
      // respectCooldown: a render must never be the thing that repeatedly pays
      // for a pool that has nothing left to find.
      const topUp = () => growPool(admin, settings, { respectCooldown: true });
      poolSize = await countActivePool(admin);
      if (poolSize === 0) {
        // Inline only when there is nothing at all to show, so the game is
        // playable on a fresh install without a separate job having run first.
        await topUp();
        poolSize = await countActivePool(admin);
      } else if (poolSize < POOL_LOW_WATER_MARK) {
        after(async () => {
          await topUp();
        });
      }

      const voted = await loadVotedTradeIds(admin, votedTradeKeys(voter));

      for (let attempt = 0; attempt < BUILD_ATTEMPTS && !initialRound; attempt += 1) {
        const tradeId = await selectTradeId(admin, voted);
        if (!tradeId) {
          initialError = "pool_empty";
          break;
        }
        // A failed read is not a trade that cannot be built: stop and say so.
        const loaded = await loadRound(admin, tradeId).catch((err: unknown) => {
          console.error("[would-you-rather] round load failed", err);
          return "unread" as const;
        });
        if (loaded === "unread") {
          initialError = "server_error";
          break;
        }
        if (!loaded) {
          voted.add(tradeId);
          continue;
        }
        // A crawler is not a player: its views must not move the served counts
        // that decide which trades are offered first.
        if (!userAgent({ headers: await headers() }).isBot) await markServed(admin, loaded.pool);
        initialRound = loaded.round;
      }
      if (!initialRound && !initialError) initialError = "pool_empty";
    }
  }

  // Masthead figures. Neither says anything about any individual trade.
  if (poolSize === 0) poolSize = await countActivePool(admin);
  const votesCast = await voteTotal;

  // Names only, for the grading notice. Says nothing about any trade.
  const decisionNames = await loadDecisionValuesNames();

  const webApplicationLd = webApplicationJsonLd({
    name: META_TITLE,
    description: META_DESCRIPTION,
    url: "/games/would-you-rather",
    category: "GameApplication",
  });

  return (
    <main id="main">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(webApplicationLd) }}
      />
      <PageBody flush>
        <PageMasthead
          eyebrow="Games"
          title="Would You Rather?"
          description="A real trade, out of a real league, with the managers' names taken off. Call the winner. Then see where everyone else landed, and what the full Signal Check grade says about the pieces."
          stats={[
            {
              label: "Trades to call",
              value: poolSize.toLocaleString(),
              detail: "Real deals, real leagues",
              accent: "cyan",
            },
            {
              label: "Votes cast",
              value: votesCast === null ? "Not available" : votesCast.toLocaleString(),
              detail: "Site and Discord",
              accent: "purple",
            },
          ]}
        />
      </PageBody>

      <PageColumns
        railLabel="How the game works and where to go next"
        rail={
          <>
            <Panel eyebrow="Before you vote" title="How this works" headingLevel={2}>
              <ol
                role="list"
                className="space-y-3 text-base leading-relaxed text-ink-muted"
              >
                <Step n={1}>
                  You get one real trade from a synced Sleeper league. The league
                  is named and its rules are shown, because the same two players
                  are a different deal in a superflex TE premium league than in a
                  standard one.
                </Step>
                <Step n={2}>
                  The two managers are not named, here or anywhere else. They are
                  Team A and Team B.
                </Step>
                <Step n={3}>
                  You see no values, no grade and no hint of what FF Beacon thinks
                  until your vote is in. That is the whole game: an unprimed call.
                </Step>
                <Step n={4}>
                  Then everything opens up at once. Where the room voted, the full
                  Signal Check verdict, and what that league's own numbers say
                  about every player who moved.
                </Step>
              </ol>
            </Panel>

            <Panel eyebrow="Playing" title="What an account changes" headingLevel={2}>
              <ul role="list" className="space-y-3 text-base leading-relaxed text-ink-muted">
                <li>
                  {settings.guest_vote_limit === 0
                    ? "An account is needed to vote."
                    : `You get ${settings.guest_vote_limit} ${settings.guest_vote_limit === 1 ? "trade" : "trades"} without one, so you can see what the game is before deciding.`}
                </li>
                <li>
                  After that, signing in is what lets a vote be counted once per
                  person. Without it the percentages would not be worth reading.
                </li>
                <li>Most of FF Beacon works with no account. Some parts need a free one.</li>
              </ul>
              {!isAuthenticated && (
                <Link
                  href="/login?next=%2Fgames%2Fwould-you-rather"
                  className="ss-btn ss-btn-outline mt-3"
                >
                  <Users aria-hidden="true" className="h-4 w-4" />
                  Sign in or create an account
                </Link>
              )}
            </Panel>

            <Panel eyebrow="Elsewhere" title="Where to go next" headingLevel={2}>
              <div className="grid gap-2">
                <LinkTile
                  href="/tools/trade-calculator"
                  icon={Scale}
                  title="Signal Check Trade Calculator"
                  body="Grade a trade of your own, with the same pipeline behind the reveal."
                  accent="purple"
                />
                <LinkTile
                  href="/tools/league-pulse"
                  icon={BarChart3}
                  title="League Pulse"
                  body="Your own league, with Power Pulse and Positional WAR on it."
                />
                <LinkTile
                  href="/games/signal-scout"
                  icon={Newspaper}
                  title="Signal Scout"
                  body="The other game. A hidden player, a handful of clues."
                />
                <LinkTile
                  href="/tools"
                  icon={Wrench}
                  title="Every free tool"
                  body="On The Clock, the FAAB calculator, and the rest."
                />
              </div>
            </Panel>
          </>
        }
      >
        <WouldYouRatherClient
          initialRound={initialRound}
          initialError={initialError}
          initialGuestVotesRemaining={remaining}
          guestVotesUsed={used}
          isAuthenticated={isAuthenticated}
          decisionNames={decisionNames}
        />
      </PageColumns>
      {/* Beneath both columns. Generic on purpose: it carries no round and no
          review, only the guest allowance, which is a setting rather than an
          answer (see the rule at the top of written-sections.tsx). */}
      <PageBody flush>
        <WrittenSections
          guestVoteLimit={settings.guest_vote_limit}
          discordEnabled={settings.discord.enabled}
        />
      </PageBody>
    </main>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden="true"
        className="ss-tag ss-tag-ink mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center px-0"
      >
        {n}
      </span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}
