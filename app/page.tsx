import type { Metadata } from "next";
import { Suspense } from "react";
import { headers } from "next/headers";
import { pageShareMetadata } from "@/lib/page-og";
import Link from "next/link";
import { MemberHeroCta } from "@/components/member-hero-cta";
import { HomeGamePlanStrip } from "@/components/membership/home-game-plan-strip";
import { loadHomeStrip } from "@/lib/membership/ad-state";
import { isDiscordMember } from "@/lib/discord-membership";
import {
  getDiscordGuildStats,
  type DiscordGuildStats,
} from "@/lib/discord-stats";
import {
  loadHomeContent,
  type HomeFormatRow,
  type HomeSourceRow,
} from "@/lib/home-content";
import type { LatestBrief, RelayCardData } from "@/lib/relays/load";
import { RelayGrid } from "@/components/relays/relay-grid";
import { LatestBriefPanel } from "@/components/relays/latest-brief-panel";
import { DiscordGlyph } from "@/components/discord-glyph";
import { AuthorPortrait } from "@/components/author-portrait";
import {
  Workflow,
  Wrench,
  Calculator,
  ListChecks,
  Scale,
  Search,
  Swords,
  Shield,
  UserSearch,
  Timer,
  ArrowRight,
  Radar,
  Vote,
  Clock,
  Layers,
  Hourglass,
  BookOpen,
  Users,
  BarChart3,
  Users2,
  CheckCircle2,
  HeartHandshake,
  Accessibility,
  Keyboard,
  Smartphone,
  Eye,
  Headphones,
  Trophy,
  ListOrdered,
  TrendingUp,
  Cog,
  Crosshair,
  GraduationCap,
  type LucideIcon,
} from "lucide-react";
import { formatEasternShortDate } from "@/lib/datetime";
import { SITE } from "@/lib/site";
import { TERM_COUNT } from "@/lib/guides/fantasy-football-terms";
import {
  PUBLISHED_GUIDES,
  newestPublishedGuide,
  type PublishedGuide,
} from "@/lib/guides/published";
import type { ToolHref } from "@/lib/tools-catalog";
import { listedTools } from "@/lib/listed-tools";
import { isMockDraftListed } from "@/lib/mock-draft/listed";
import { MockDraftBar } from "@/components/mock-draft/mock-draft-bar";
import type { HomepageToolCard } from "@/lib/site-layout/default-settings";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { ToolBadgePill } from "@/components/tool-badge";
import { hasSupabaseAuthCookie } from "@/lib/supabase/auth-cookie";
import { guestHomeFormTiming } from "@/lib/cockpit/guest-home";
import { GuestHomeForm } from "@/components/cockpit/guest-home-form";
import { GuestHomeFormAfterCheck } from "@/components/cockpit/guest-home-form-after-check";
import { createClient } from "@/lib/supabase/server";
import { isSignedIn } from "@/lib/sleeper-handle/resolve";
import { homeNeedsSessionCheck, whichHome } from "@/lib/cockpit/member-home";
import { CockpitHome } from "@/components/cockpit/cockpit-home";

// What the homepage says about itself to a search engine and to anyone who
// pastes the link into a group chat. Leads with what is free and what you get,
// because that is the question a stranger is actually asking.
//
// The title names the site in the words people search for ("fantasy football
// rankings", tools, news). The slogan it replaced matched no search anyone types
// (docs/seo-audit/seo-audit-and-plan.md, finding B03). The slogan stays as the
// page's h1. 57 characters, under the 60 a results page shows.
const HOME_TITLE = "FF Beacon: Free Fantasy Football Rankings, Tools and News";
const HOME_DESCRIPTION =
  "Free fantasy football rankings, trade grades, draft help, and league tools, with a Discord to sanity-check your lineup. Works by ear or by eye.";

export const metadata: Metadata = {
  // `absolute` bypasses the root layout's "%s | FF Beacon" title template so
  // the homepage renders this exact string.
  title: {
    absolute: HOME_TITLE,
  },
  description: HOME_DESCRIPTION,
  alternates: {
    canonical: "/",
  },
  ...pageShareMetadata({
    key: "home",
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    path: "/",
  }),
};

export const dynamic = "force-dynamic";

/**
 * What each homepage tool card says: only the words and the icon.
 *
 * Which order the cards run in, how wide each one is, and which carry a tag or
 * a highlight is the admin-edited site layout (lib/site-layout, edited at
 * /admin/site-layout). Typed as a full record over every tool, so a tool added
 * to the catalog without card copy is a type error rather than a blank card.
 */
type ToolCardContent = {
  title: string;
  description: string;
  cta: string;
  icon: LucideIcon;
};

const TOOL_CARD_CONTENT: Record<ToolHref, ToolCardContent> = {
  "/tools/league-pulse": {
    title: "Sleeper League Pulse",
    description:
      "Type in your Sleeper username, or save it once and skip the typing, and pull back every league you are in: real rosters, recent trades, draft picks, and power rankings tuned to each league's own scoring.",
    cta: "Check your league's pulse",
    icon: Workflow,
  },
  "/tools/trade-calculator": {
    title: "Signal Check Trade Calculator",
    description:
      "Thinking about a trade? Build both sides in our fantasy football trade calculator and get the Beacon Verdict: who wins, by how much, and why, in plain English and weighted for your league's exact scoring.",
    cta: "Analyze a trade",
    icon: Scale,
  },
  "/tools/who-should-i-start": {
    title: "Beacon Breakdown: Who Should I Start?",
    description:
      "Put your players in and get a start/sit verdict built from this week's projections and matchups, with the confidence to back it.",
    cta: "Find out who to start",
    icon: Swords,
  },
  "/tools/custom-rankings": {
    title: "Beacon Ranker: Custom Rankings",
    description:
      "Build your own fantasy football rankings by picking between two players at a time. Start from our rankings, draw tiers, and see where you disagree with FF Beacon.",
    cta: "Build your rankings",
    icon: ListChecks,
  },
  "/tools/faab": {
    title: "FAAB Calculator",
    description:
      "Heading into waivers and not sure what to spend? Get a recommended bid range that weighs a player's real value against how badly your roster needs them, in plain English.",
    cta: "Run a bid",
    icon: Calculator,
  },
  "/tools/free-agent-finder": {
    title: "Free Agent Finder",
    description:
      "Heard a name on Sunday morning? Check that one player against every Sleeper league you are in at once and see which ones still have him unowned.",
    cta: "Find a free agent",
    icon: Search,
  },
  "/tools/manager-pulse": {
    title: "Manager Pulse",
    description:
      "About to offer a trade and want to know who you are dealing with? Type their Sleeper username and see four seasons of how they actually play: the players they keep buying, what they overpay for, and how often they win.",
    cta: "Scout a manager",
    icon: UserSearch,
  },
  "/tools/mock-draft": {
    title: "Mock Draft Room",
    description:
      "Run a dynasty startup draft with friends in a live room. The computer drafts for any team nobody takes.",
    cta: "Start a mock draft",
    icon: Users,
  },
  "/tools/on-the-clock": {
    title: "On The Clock",
    description:
      "Drafting right now? Connect your live Sleeper draft and we will call out where your team needs help, run trade offers with a calculator and an analyzer for startup and rookie drafts, and open every team roster, the full trade history, live power rankings, and startup draft grades and awards.",
    cta: "Open the draft room",
    icon: Timer,
  },
};

/** What the member-aware hero and CTA need: auth state plus a live Discord read.
 *  Kept separate from loadHomeContent() because neither can run inside
 *  unstable_cache (it forbids cookies()) and neither is safe to share across
 *  readers the way the public content is. */
type MemberContext = {
  isMember: boolean;
  discordStats: DiscordGuildStats | null;
};

async function loadMemberContext(): Promise<MemberContext> {
  // Confirmed Discord members don't need the "Join our Discord" hero/CTA
  // buttons; they get pointed at the toolkit instead. Live guild stats power the
  // hero's community card (null when Discord can't be reached, handled below).
  const [isMember, discordStats] = await Promise.all([
    isDiscordMember(),
    getDiscordGuildStats(),
  ]);
  return { isMember, discordStats };
}

/**
 * Asks the session whether the reader is signed in. Never throws: a check that
 * could not be made is null, which is not a signed-in reader. The client comes
 * back with the answer so the cockpit home can reuse the memoized read.
 */
async function readSession(): Promise<{
  signedIn: boolean | null;
  supabase: Awaited<ReturnType<typeof createClient>>;
} | null> {
  try {
    const supabase = await createClient();
    return { signedIn: await isSignedIn(supabase), supabase };
  } catch {
    return null;
  }
}

export default async function HomePage() {
  // A hint only, read off the request with no network round trip. It decides
  // WHEN the guest form can render, never who the reader is: with no cookie
  // the form renders with the page, and with one the session is asked first
  // (lib/cockpit/guest-home.ts).
  const hasAuthCookie = hasSupabaseAuthCookie((await headers()).get("cookie"));

  // The content read starts first and is not awaited yet, so nothing below
  // waits behind it.
  const content = loadHomeContent();
  // The switch, from the cached layout read. It is known before the session is
  // asked anything, so with the switch off this page makes no session read of
  // its own, auth cookie or not: it costs what it cost before the cockpit.
  const layout = await loadSiteLayout();
  const memberHomeOn = layout.cockpit.memberHome;

  // The session read for the member home (CK-T132), started beside the content
  // read so it never waits behind it. Started only with the switch on AND an
  // auth cookie on the request: a crawler or a signed-out reader has no
  // cookie, so they cost no read at all.
  //
  // isSignedIn is a session read and one read of the reader's own row. It
  // cannot make a Sleeper request, so this function never waits on Sleeper.
  const needsSession = homeNeedsSessionCheck(memberHomeOn, hasAuthCookie);
  const session = needsSession ? readSession() : null;

  // The session alone: the member home uses none of the content.
  const sessionAnswer = await session;

  // With the switch off, or with no auth cookie, the page below is the page it
  // has always been. With both, the session decides: only a reader who really
  // is signed in gets the cockpit home, and the cookie alone never renders
  // member content. Everything that can reach Sleeper is inside Suspense, in
  // CockpitHome. The metadata export above is the same for every reader.
  if (needsSession && sessionAnswer) {
    if (
      whichHome({
        switchOn: memberHomeOn,
        hasAuthCookie,
        signedIn: sessionAnswer.signedIn,
      }) === "cockpit"
    ) {
      return (
        <main id="main">
          {/* The same client the session was read with, so the cockpit home's
              own reads of the reader's row reuse that one memoized answer. */}
          <CockpitHome supabase={sessionAnswer.supabase} />
        </main>
      );
    }
  }

  // The Beacon Plus offer, the free Game Plan strip, or nothing: once the Game
  // Plan is premium the free strip would be untrue. It reads memoized settings
  // and prices, never the reader, and runs beside the content read so the ad adds
  // no wait of its own.
  const [{ latestBrief, relays, formats, sources, newsFailed }, gamePlanStrip, mockDraftOn] =
    await Promise.all([
      content,
      layout.homepage.blueprintStrip.enabled ? loadHomeStrip() : null,
      isMockDraftListed(),
    ]);

  // Started here, not awaited: Hero and CtaSection each read this same promise
  // from their own Suspense boundary, so the auth check and the Discord call
  // run exactly once and the static sections below don't wait on either of them.
  const memberContext = loadMemberContext();

  return (
    <main id="main">
      <Hero memberContext={memberContext} hasAuthCookie={hasAuthCookie} />
      <MockDraftBar placement="home" thin className="mt-2" />
      <HomeGamePlanStrip
        strip={gamePlanStrip}
        eyebrow={<SectionEyebrow>New in League Pulse</SectionEyebrow>}
      />
      <ToolsSection cards={listedTools(layout.homepage.cards, mockDraftOn)} />
      <GamesSection />
      <GuidesSection />
      <ArticlesSection latestBrief={latestBrief} relays={relays} newsFailed={newsFailed} />
      <SourcesFormatsSection formats={formats} sources={sources} />
      <FounderSection />
      <CtaSection memberContext={memberContext} />
    </main>
  );
}

/* ---------- Hero ---------- */

type HeroFeature = { icon: LucideIcon; label: string };

const HERO_FEATURES: HeroFeature[] = [
  { icon: Wrench, label: "Free tools, optional upgrades" },
  { icon: Users, label: "Real community help" },
  { icon: BarChart3, label: "League-specific insights" },
];

function Hero({
  memberContext,
  hasAuthCookie,
}: {
  memberContext: Promise<MemberContext>;
  /** The auth cookie hint. See guestHomeFormTiming. */
  hasAuthCookie: boolean;
}) {
  return (
    <header>
      <div className="ss-page flex flex-wrap items-end gap-x-12 gap-y-8 pb-12 pt-8">
        {/* Left: the headline at poster size, then the copy and the buttons. */}
        <div className="min-w-0 flex-[999_1_600px]">
          {/* aria-label gives the h1 a single accessible name covering the
              entire headline, so heading navigation announces it as one piece
              even though one word sits in a highlight span. The inner content
              is NOT aria-hidden, which would remove the text from the
              accessibility tree and break mouse-hover-to-read features. */}
          <h1
            id="hero-heading"
            aria-label="Your signal through the fantasy noise."
            className="ss-display text-[clamp(56px,10.5vw,120px)] tracking-[-0.015em]"
          >
            Your <span className="ss-mark">signal</span> through the fantasy
            noise.
          </h1>
          {/* The guest's way in: a Sleeper username, straight to League Pulse.
              The h1 stays the first element of the column. A reader with no
              auth cookie gets the form with the page. A reader with one gets
              it only after the session says they are signed out, so a
              signed-in member never sees it, and the empty fallback means
              nothing flashes for them while that is checked. */}
          {guestHomeFormTiming(hasAuthCookie) === "with-page" ? (
            <GuestHomeForm />
          ) : (
            <Suspense fallback={null}>
              <GuestHomeFormAfterCheck />
            </Suspense>
          )}
          <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-ink-muted">
            We are a community first, and everything we build grows out of that.
            Our mission is simple: keep sharp fantasy football help within reach of everyone. The heart of it lives in our Discord, where real people
            answer your lineup, trade, and draft questions for free, no matter how new you are.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {/* Short labels on purpose: the hero shows two of these three
                buttons at once, and the longer wording pushed the pair onto two
                rows at phone width. */}
            <Suspense fallback={<HeroCtaFallback />}>
              <HeroPrimaryCta memberContext={memberContext} />
            </Suspense>
            <Link href="/rankings" className="ss-btn ss-btn-outline">
              <BarChart3 aria-hidden="true" className="h-4 w-4" />
              Player Rankings
            </Link>
          </div>

          <ul
            className="mt-8 flex flex-wrap gap-x-6 gap-y-2"
            role="list"
            aria-label="What sets FF Beacon apart"
          >
            {HERO_FEATURES.map(({ icon: Icon, label }) => (
              <li
                key={label}
                className="inline-flex items-center gap-2 text-[15px] font-semibold text-ink"
              >
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                {label}
              </li>
            ))}
          </ul>

          {/* Byline. Same "By {name}" pattern as the guide pages (rel="author"
              ties the link to the person their Article schema already names).
              Beacon Brief articles credit FF Beacon as author instead, because
              software drafts them. */}
          <p className="mt-6 text-sm text-ink-subtle">
            Built by{" "}
            <Link
              rel="author"
              href={SITE.author.bylineHref}
              className="ss-link font-semibold text-ink"
            >
              {SITE.author.name}
            </Link>
            .
          </p>
        </div>

        {/* Right: the Discord community call with live guild stats. */}
        <div className="min-w-0 flex-[1_1_340px]">
          <Suspense fallback={<DiscordCardFallback />}>
            <DiscordCommunityCardAsync memberContext={memberContext} />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

/** The hero's primary CTA, resolved from the shared member/Discord read. A
 *  thin async wrapper rather than passing a boolean prop, so this piece alone
 *  can sit behind its own Suspense boundary while the static headline and
 *  copy beside it render immediately. */
async function HeroPrimaryCta({
  memberContext,
}: {
  memberContext: Promise<MemberContext>;
}) {
  const { isMember } = await memberContext;
  return (
    <MemberHeroCta
      isMember={isMember}
      size="lg"
      memberMode="link"
      memberHref="/tools"
      memberLabel="Free Tools"
      memberIcon="tools"
      joinLabel="Join Discord"
    />
  );
}

/** Loading placeholder for the hero's primary CTA button. Same min-height as
 *  the real button (min-h-11) so it doesn't shift the layout when it resolves. */
function HeroCtaFallback() {
  return (
    <span role="status" className="inline-flex">
      <span
        aria-hidden="true"
        className="h-11 w-40 animate-pulse motion-reduce:animate-none bg-wash"
      />
      <span className="sr-only">Loading membership status</span>
    </span>
  );
}

/** Thin async wrapper so the Discord community card can sit behind its own
 *  Suspense boundary, independent of the hero's headline and the primary CTA
 *  button beside it. */
async function DiscordCommunityCardAsync({
  memberContext,
}: {
  memberContext: Promise<MemberContext>;
}) {
  const { isMember, discordStats } = await memberContext;
  return <DiscordCommunityCard isMember={isMember} stats={discordStats} />;
}

/** Loading placeholder for the Discord community call. Same band and a height
 *  close to its common case (the stats row, not the no-stats paragraph) so the
 *  layout doesn't jump when the real block streams in. */
function DiscordCardFallback() {
  return (
    <div role="status" className="band p-6 sm:p-7">
      <div aria-hidden="true" className="space-y-3">
        <div className="h-6 w-48 animate-pulse motion-reduce:animate-none bg-wash" />
        <div className="h-16 w-full animate-pulse motion-reduce:animate-none bg-wash" />
        <div className="h-12 w-full animate-pulse motion-reduce:animate-none bg-wash" />
      </div>
      <span className="sr-only">
        Loading our Discord community's live numbers
      </span>
    </div>
  );
}

/**
 * "The heart of FF Beacon" call: a band holding LIVE Discord guild numbers
 * (total members and how many are online right now) pulled from Discord's own
 * API, set as poster figures. Its footer adapts to membership: non-members get
 * the Join invite, confirmed members get a welcome-back note. When live stats
 * can't be fetched the block still renders, just without the figures.
 */
function DiscordCommunityCard({
  isMember,
  stats,
}: {
  isMember: boolean;
  stats: DiscordGuildStats | null;
}) {
  const memberCount = stats ? formatCount(stats.memberCount) : null;
  const onlineCount = stats ? formatCount(stats.onlineCount) : null;

  return (
    <section
      aria-labelledby="discord-card-heading"
      className="band p-6 sm:p-7"
    >
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="shrink-0 text-ink">
          <DiscordGlyph className="h-8 w-8" />
        </span>
        <div>
          <h2
            id="discord-card-heading"
            className="ss-display text-[34px] text-ink"
          >
            The heart of FF Beacon
          </h2>
          <p className="ss-label mt-1 text-ink-muted">Our Discord community</p>
        </div>
      </div>

      {stats ? (
        <dl className="mt-6 flex gap-8">
          <div>
            <dt className="ss-label flex items-center gap-1.5 text-ink-muted">
              <Users2 aria-hidden="true" className="h-3.5 w-3.5" />
              Members
            </dt>
            <dd className="ss-display mt-1 text-[64px] text-accent">
              {memberCount}
            </dd>
          </div>
          <div>
            <dt className="ss-label flex items-center gap-1.5 text-ink-muted">
              <span
                aria-hidden="true"
                className="hero-live-dot inline-block h-2 w-2 bg-ink"
              />
              Online now
            </dt>
            <dd className="ss-display mt-1 text-[64px] text-accent">
              {onlineCount}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mt-6 text-base leading-relaxed text-ink-muted">
          Real people answering real fantasy questions, every day. Lineup calls,
          trade gut-checks, and draft help, all free.
        </p>
      )}

      <p
        aria-hidden="true"
        className="mt-6 text-[15px] font-semibold text-ink"
      >
        Real people. Real answers. Real results.
      </p>

      {/* Membership-aware footer CTA. Non-members see the Join invite; confirmed
          members get a welcome-back note instead of a redundant invite. */}
      {isMember ? (
        <div className="mt-6 flex items-center gap-2 text-[15px] font-semibold text-ink">
          <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
          You are in the crew. Thanks for being here.
        </div>
      ) : (
        <a
          href="/join"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Join our Discord (opens in new tab)"
          className="ss-btn mt-6 w-full"
        >
          <DiscordGlyph className="h-5 w-5" />
          Join our Discord
        </a>
      )}
    </section>
  );
}

/** Compact human count: 1,243 stays as-is; 12,842 -> 12.8K. */
function formatCount(n: number): string {
  if (n < 10_000) return n.toLocaleString("en-US");
  return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`;
}

/* ---------- Featured tools ---------- */

/** The numbered tool index: one ruled row per tool, two columns on a wide
 *  screen. The admin layout still sets the order and the badge of each row; its
 *  card widths and highlight colors no longer apply to a row. */
function ToolsSection({ cards }: { cards: HomepageToolCard[] }) {
  return (
    <section aria-labelledby="tools-heading" className="ss-page pt-12 md:pt-16">
      <div className="ss-section">
        <SectionEyebrow>Free tools, most need no signup</SectionEyebrow>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3">
          <h2
            id="tools-heading"
            className="ss-display text-[28px] sm:text-[32px]"
          >
            Read your league, ace your draft, win your week.
          </h2>
          <Link href="/tools" className="ss-btn ss-btn-outline ss-btn-sm">
            See all tools
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-6 grid gap-x-12 md:grid-cols-2">
          {cards.map((card, i) => (
            <ToolCard key={card.href} card={card} index={i} />
          ))}
        </div>
      </div>
    </section>
  );
}

function ToolCard({ card, index }: { card: HomepageToolCard; index: number }) {
  const { title, description, cta } = TOOL_CARD_CONTENT[card.href];
  const { badge } = card;
  const numeral = String(index + 1).padStart(2, "0");
  // The link's text is the same as it was before the redesign: a card with a
  // badge reads badge, title, description, call to action, and a card without
  // one reads its numeral first. So the numeral of a badged card is drawn by
  // CSS from a data attribute and adds no text to the link, and the badge sits
  // before the heading in the source while flex order shows it after.
  return (
    <Link href={card.href} className="ss-row group items-start">
      {badge ? (
        <span
          aria-hidden="true"
          data-numeral={numeral}
          className="ss-display min-w-[44px] text-[34px] text-violet-ink before:content-[attr(data-numeral)]"
        />
      ) : (
        <span
          aria-hidden="true"
          className="ss-display min-w-[44px] text-[34px] text-violet-ink"
        >
          {numeral}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {badge && (
            <span className="order-last inline-flex">
              <ToolBadgePill badge={badge} />
            </span>
          )}
          <h3 className="text-[19px] font-bold text-ink group-hover:underline">
            {title}
          </h3>
        </div>
        <p className="mt-1 text-[15px] leading-relaxed text-ink-muted">
          {description}
        </p>
        <span className="mt-2 inline-flex items-center gap-1.5 text-[15px] font-bold text-ink underline">
          {cta}
          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
        </span>
      </div>
    </Link>
  );
}

/* ---------- Games ---------- */

type FeaturedGame = {
  /** Absent while the game is still being built. A row with no href renders
   *  as a non-interactive "coming soon" placeholder rather than a dead link.
   *  Nothing is in that state right now; the branch stays for the next one. */
  href?: string;
  title: string;
  description: string;
  /** Only meaningful on a playable game. */
  cta?: string;
  icon: LucideIcon;
  status: string;
};

const FEATURED_GAMES: FeaturedGame[] = [
  {
    href: "/games/signal-scout",
    title: "Signal Scout",
    description:
      "A mystery player. A handful of clues. Decode the scouting profile and name the player before the signal burns out.",
    cta: "Start scouting",
    icon: Radar,
    status: "New",
  },
  {
    href: "/games/would-you-rather",
    title: "Would You Rather?",
    description:
      "A real trade out of a real league, with the managers' names taken off. Call the winner, then see how the room voted and what the full grade says.",
    cta: "Call a trade",
    icon: Vote,
    status: "New",
  },
  {
    href: "/games/long-shot",
    title: "Long Shot",
    description:
      "The same five fantasy prompts for everyone, every day. Name a player who fits. The answer everyone gives scores 10; the one nobody rosters scores 100.",
    cta: "Play today's five",
    icon: Crosshair,
    status: "New",
  },
];

function GamesSection() {
  return (
    <section aria-labelledby="games-heading" className="ss-page pt-12 md:pt-16">
      <div className="ss-section">
        <SectionEyebrow>Free games, real data</SectionEyebrow>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3">
          <h2
            id="games-heading"
            className="ss-display text-[28px] sm:text-[32px]"
          >
            Guess the player. Pick a side.
          </h2>
          <Link href="/games" className="ss-btn ss-btn-outline ss-btn-sm">
            See all games
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-6">
          {FEATURED_GAMES.map((game) => (
            // Keyed by title, not href: an unbuilt game has no href yet.
            <GameCard key={game.title} game={game} />
          ))}
        </div>
      </div>
    </section>
  );
}

function GameCard({ game }: { game: FeaturedGame }) {
  const { href, title, description, cta, status } = game;

  // A game still being built is a non-interactive row with a dashed tag.
  // Rendering it as a Link would put a dead destination in the tab order and
  // promise a page that does not exist.
  if (!href) {
    return (
      <div className="ss-row flex-wrap">
        <span className="ss-tag ss-tag-dashed order-3">
          <Clock aria-hidden="true" className="mr-1 inline h-3 w-3" />
          {status}
        </span>
        <h3 className="order-1 min-w-[190px] text-[22px] font-bold text-ink-muted">
          {title}
        </h3>
        <p className="order-2 min-w-0 flex-1 text-[15px] text-ink-muted">
          {description}
        </p>
        <span className="order-4 text-[15px] font-semibold text-ink-subtle">
          In development
        </span>
      </div>
    );
  }

  // Source order is status, title, description, call to action, the order the
  // link has always read in. Flex order puts the title first on screen.
  return (
    <Link href={href} className="ss-row group flex-wrap">
      <span className="ss-tag ss-tag-lamp order-3">{status}</span>
      <h3 className="order-1 min-w-[190px] text-[22px] font-bold group-hover:underline">
        {title}
      </h3>
      <p className="order-2 min-w-0 flex-1 text-[15px] leading-relaxed">
        {description}
      </p>
      <span className="order-4 inline-flex items-center gap-1.5 text-[15px] font-bold underline">
        {cta}
        <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
      </span>
    </Link>
  );
}

/* ---------- Sources and formats ---------- */

// Row shapes are owned by lib/home-content.ts, which is what actually queries
// them; these are local aliases so the rest of this file doesn't have to spell
// out the "Home" prefix everywhere.
type FormatRow = HomeFormatRow;
type SourceRow = HomeSourceRow;

const BEACON_SOURCE_SLUG = "ffbeacon";

/** How many of the currently active formats a source actually publishes for.
 *  A null supported list means "every active format" (see source_registry). */
function coverageCount(
  source: SourceRow,
  activeFormatSlugs: Set<string>,
): number {
  if (!source.supported_format_slugs) return activeFormatSlugs.size;
  return source.supported_format_slugs.filter((s) => activeFormatSlugs.has(s))
    .length;
}

/** Plain-English expansion of a format's abbreviations, for sighted and
 *  screen-reader users alike (SF becomes Superflex, TEP becomes TE premium). */
function describeFormat(f: FormatRow): string {
  const parts: string[] = [];
  if (f.slug.startsWith("bestball")) parts.push("Best Ball");
  parts.push(f.league_type === "dynasty" ? "Dynasty" : "Redraft");
  parts.push(
    f.scoring_type === "ppr"
      ? "PPR"
      : f.scoring_type === "half_ppr"
        ? "Half PPR"
        : "Standard",
  );
  if (f.is_superflex) parts.push("Superflex");
  if (Number(f.te_premium_bonus) > 0) parts.push("TE premium");
  return parts.join(", ");
}

function SourcesFormatsSection({
  formats,
  sources,
}: {
  formats: FormatRow[];
  sources: SourceRow[];
}) {
  // Both lists are never really empty, so an empty one is a read that failed.
  // The section is left out: it would count zero sources or zero league types.
  if (formats.length === 0 || sources.length === 0) return null;

  const activeFormatSlugs = new Set(formats.map((f) => f.slug));
  const beacon = sources.find((s) => s.slug === BEACON_SOURCE_SLUG) ?? null;
  const otherSources = sources.filter((s) => s.slug !== BEACON_SOURCE_SLUG);

  return (
    <section aria-labelledby="data-heading" className="ss-page pt-12 md:pt-16">
      <div className="ss-section">
        <SectionEyebrow>Rankings for your league</SectionEyebrow>
        <h2
          id="data-heading"
          className="ss-display mt-2 text-[28px] sm:text-[32px]"
        >
          However your league scores, we have rankings to match.
        </h2>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-muted">
          Compare {sources.length} trusted ranking source
          {sources.length === 1 ? "" : "s"} side by side, or just trust our own
          FF Beacon number. Every set of rankings is tuned to your exact
          scoring, across {formats.length} league types. Pick yours once and the
          whole site follows along.
        </p>

        {/* --- Sources --- */}
        <h3
          id="sources-subheading"
          className="mt-12 text-[18px] font-bold text-ink"
        >
          Where the numbers come from
        </h3>

        {beacon && <FeaturedSourceCard source={beacon} />}

        {otherSources.length > 0 && (
          <ul
            className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            role="list"
            aria-label="Other ranking sources"
          >
            {otherSources.map((source) => (
              <li key={source.slug}>
                <SourceCard
                  source={source}
                  coverage={coverageCount(source, activeFormatSlugs)}
                />
              </li>
            ))}
          </ul>
        )}

        {/* --- Formats --- */}
        <h3
          id="formats-subheading"
          className="mt-12 text-[18px] font-bold text-ink"
        >
          Pick your scoring ({formats.length} league types)
        </h3>
        <ul
          className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          role="list"
          aria-labelledby="formats-subheading"
        >
          {formats.map((format) => (
            <li key={format.slug}>
              {/* Links at the format's own page, not /rankings?format=. The path
                  is the indexable URL for this format; the query param version
                  canonicalizes away, so linking it would spend the homepage's link
                  equity on a URL that consolidates elsewhere. */}
              <Link
                href={`/rankings/${format.slug}`}
                className="group flex h-full flex-col border-t border-line-soft py-4"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-base font-medium text-ink">
                    {format.display_name}
                  </span>
                  <ArrowRight
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-ink-subtle transition-all group-hover:translate-x-0.5 group-hover:text-accent motion-reduce:transition-none"
                  />
                </span>
                <span className="mt-1 text-xs text-ink-muted">
                  {describeFormat(format)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Small tag used for source metadata (cadence, coverage, data type). */
function MetaPill({ children }: { children: React.ReactNode }) {
  return (
    <span className="ss-tag">
      {children}
    </span>
  );
}

function sourceMetaPills(source: SourceRow, coverage: number) {
  const cadence =
    source.update_cadence.charAt(0).toUpperCase() +
    source.update_cadence.slice(1);
  const hasPicks = source.data_type.includes("draft_pick_values");
  return (
    <>
      <MetaPill>{cadence} updates</MetaPill>
      <MetaPill>
        {coverage} format{coverage === 1 ? "" : "s"}
      </MetaPill>
      <MetaPill>
        {hasPicks ? "Player and pick values" : "Player values"}
      </MetaPill>
    </>
  );
}

/** The FF Beacon source, given prominence: our own proprietary ranking. */
function FeaturedSourceCard({ source }: { source: SourceRow }) {
  return (
    <Link
      href={`/rankings?source=${source.slug}`}
      className="group relative mt-6 flex flex-col border-t border-line-soft py-6"
    >
      <div className="relative flex flex-wrap items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-12 w-12 items-center justify-center border border-line"
        >
          <Radar className="h-6 w-6" />
        </span>
        <div>
          <span className="ss-tag">
            Our secret sauce
          </span>
          <h4 className="mt-1 text-xl font-semibold text-ink">
            {source.display_name} value
          </h4>
        </div>
      </div>

      <p className="relative mt-4 max-w-2xl text-base leading-relaxed text-ink-muted">
        Our own number, and we keep the recipe behind the counter. A proprietary
        model does the heavy number-crunching, AI-powered analytics sweat the
        close calls, and our founder and team add the human read that pure math
        always misses. What you get is a single FF Beacon value, tuned to cut
        through the noise instead of echoing it.
      </p>

      <div className="relative mt-6 flex flex-wrap items-center gap-2">
        <MetaPill>
          {source.update_cadence.charAt(0).toUpperCase() +
            source.update_cadence.slice(1)}{" "}
          updates
        </MetaPill>
        <MetaPill>Supports all league formats</MetaPill>
        <MetaPill>
          {source.data_type.includes("draft_pick_values")
            ? "Player and pick values"
            : "Player values"}
        </MetaPill>
      </div>

      <span className="mt-6 inline-flex items-center gap-1.5 self-start text-[15px] font-bold underline">
        See the FF Beacon board
        <ArrowRight
          aria-hidden="true"
          className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
        />
      </span>
    </Link>
  );
}

/** A third-party ranking source rendered from its source_registry row. */
function SourceCard({
  source,
  coverage,
}: {
  source: SourceRow;
  coverage: number;
}) {
  return (
    <Link
      href={`/rankings?source=${source.slug}`}
      className="group flex h-full flex-col border-t border-line-soft py-4"
    >
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 items-center justify-center border border-line"
        >
          <Layers className="h-4 w-4" />
        </span>
        <h4 className="text-base font-semibold text-ink">
          {source.display_name}
        </h4>
        {source.is_default && (
          <span className="ss-tag ss-tag-lamp">
            Default
          </span>
        )}
      </div>
      {source.description && (
        <p className="mt-4 flex-1 text-sm leading-relaxed text-ink-muted">
          {source.description}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {sourceMetaPills(source, coverage)}
      </div>
    </Link>
  );
}

/* ---------- Latest from the Beacon Brief ---------- */

/**
 * The Beacon Brief block: the latest published Brief beside the four newest
 * Relays (docs/beacon-brief/relays-and-briefs-plan.md, section 6.5).
 *
 * The Brief card is the thing worth a reader's click and the one page here that
 * search engines are asked to index; the Relays are the running feed and each
 * links to its own permalink and to the hub. Both columns render at every
 * breakpoint (stacked on a phone, side by side from lg), so nothing is hidden
 * from a small screen.
 *
 * When no edition exists yet the Brief column is not rendered at all and the
 * Relay column takes the full width. There is no placeholder sentence: a
 * promise that an edition is coming is thin content on the page search engines
 * read first, and the empty column it sat in was an empty grid cell.
 *
 * Heading levels: the section is an h2, the panel's edition title and the
 * "Newest reports" label are h3s under it, and each Relay card is an h4 under
 * its own group heading. The panel prints its own "Latest Brief" eyebrow, so
 * this block does not repeat those words above it.
 */
function ArticlesSection({
  latestBrief,
  relays,
  newsFailed,
}: {
  latestBrief: LatestBrief | null;
  relays: RelayCardData[];
  /** A read failed, so an empty block is not "nothing published". */
  newsFailed: boolean;
}) {
  return (
    <section aria-labelledby="articles-heading" className="ss-page pt-12 md:pt-16">
      <div className="ss-section">
        <SectionEyebrow>The Beacon Brief</SectionEyebrow>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <h2
            id="articles-heading"
            className="ss-display text-[28px] sm:text-[32px]"
          >
            What changed this week, and what to do about it.
          </h2>
          <Link
            href="/brief"
            className="ss-btn ss-btn-outline ss-btn-sm"
          >
            Open the Beacon Brief
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        </div>

        {relays.length === 0 && !latestBrief ? (
          <div className="mt-6 flex flex-col items-start py-12">
            <span
              aria-hidden="true"
              className="flex h-12 w-12 items-center justify-center border border-line"
            >
              <BookOpen className="h-6 w-6" />
            </span>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-ink-muted">
              {newsFailed
                ? "We could not load the latest reports just now. Try again in a few minutes."
                : "The desk has not accepted a report yet. The rankings, the FAAB calculator, and league sync are live and updating daily."}
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-12">
            {latestBrief && <LatestBriefPanel brief={latestBrief} headingLevel={3} />}

            {relays.length > 0 && (
              <div>
                <h3
                  id="latest-relays-heading"
                  className="mb-4 text-[18px] font-bold text-ink"
                >
                  Newest reports
                </h3>
                {/* Three compact cards across on a wide screen, one per row on
                    a phone; each headline clamps at three lines and the full
                    report is one link away. */}
                <RelayGrid relays={relays} headingLevel={4} labelledBy="latest-relays-heading" />
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- Guides ---------- */

/**
 * The guides shelf on the homepage: one spotlight above, a card grid below.
 *
 * This used to be a single card pointing at /guides, written when the shelf
 * held one guide. It now reads the register (lib/guides/published.ts), so a
 * guide that ships appears here the same day without a homepage edit.
 *
 * THE LAYOUT IS A ROW AND THEN A GRID, NOT TWO COLUMNS, and that is the whole
 * point of the shape. The spotlight and the rest used to sit side by side,
 * which worked at three guides and fell apart at ten: the spotlight card is a
 * fixed amount of words and the list beside it grows by a row every time a
 * guide ships, so the right column ran hundreds of pixels past the left one
 * and the section read as half empty. A full-width spotlight has no neighbor
 * to be shorter than, and a grid of equal cards stays even at any count
 * because the rows fill themselves.
 *
 * HOME_GUIDE_DETAILS holds the words this surface needs that the register does
 * not carry: an icon, a one-line hint, and the lessons for the spotlight. A
 * guide with no entry still renders, on a book icon and its register summary,
 * so a missing row here is a duller card rather than a missing guide.
 *
 * Every card renders at every width. One column on a phone, two from sm, three
 * from lg; nothing is hidden and no card drops a line of its text.
 */
type HomeGuideDetail = {
  icon: LucideIcon;
  hint: string;
  /** What the spotlight lists under "Inside". Only read for the newest guide. */
  lessons?: string[];
};

const HOME_GUIDE_DETAILS: Record<string, HomeGuideDetail> = {
  "fantasy-football-terms": {
    icon: BookOpen,
    hint: `${TERM_COUNT} terms, each defined once and then explained properly`,
    lessons: [
      "PPR, superflex, FAAB and every other word your league chat assumes",
      "What the analytics measure, from target share to yards per route run",
    ],
  },
  "fantasy-football-draft-guide": {
    icon: ListOrdered,
    hint: "Steals, swings and fades in every format, rebuilt nightly",
    lessons: [
      "The players going later than they should, per format",
      "Tier-based drafting and how to read a cliff",
    ],
  },
  "how-ff-beacon-works": {
    icon: Cog,
    hint: "The methodology behind every number on the site",
    lessons: [
      "The projection engine and the matchup model",
      "The reliability discount and the confidence figure",
    ],
  },
  "positional-war-explained": {
    icon: TrendingUp,
    hint: "Why scarcity beats raw points, for beginners",
    lessons: [
      "The replacement player, and why he decides everything",
      "How to read the Positional WAR curve for your own league",
      "Move the replacement line yourself and watch the gap change",
    ],
  },
  "faab-strategy": {
    icon: Calculator,
    hint: "How much to bid on the waiver wire, and when to spend it all",
    lessons: [
      "Bid ranges for a league-winner, a new starter, a streamer and a stash",
      "Why September dollars and December dollars are not the same money",
      "Reading the room: the ceiling is yours, the bid is theirs",
    ],
  },
  "fantasy-football-trade-guide": {
    icon: Scale,
    hint: "How to judge any trade before you send it",
    lessons: [
      "Why value and wins are two different scales",
      "The 2-for-1 trap, and the roster spot you get back",
      "Buying low without fooling yourself",
      "How to pitch a trade that gets accepted",
    ],
  },
  "superflex-strategy": {
    icon: Layers,
    hint: "Quarterbacks when everyone needs two",
    lessons: [
      "Why the free quarterback moves twelve places, with a live table",
      "How many quarterbacks to roster in redraft, dynasty and best ball",
      "One pillar, then let the run tell you, from any draft slot",
      "Your third quarterback is value, not wins",
    ],
  },
  "dynasty-strategy": {
    icon: Hourglass,
    hint: "When to contend, when to rebuild",
    lessons: [
      "Find your lane with the same code League Pulse uses to tag your team",
      "Why the middle is the worst place in dynasty",
      "Who the dynasty market pays for by age, live from tonight's values",
      "Rookie pick hit rates by slot, and when picks are cheapest",
    ],
  },
  "dynasty-rookie-draft": {
    icon: GraduationCap,
    hint: "Rookie picks: the odds, the price and the timing",
    lessons: [
      "What hundreds of real Sleeper rookie drafts looked like",
      "Hit rates for every pick slot, and today's price of each one",
      "NFL draft capital by position, and why landing spot comes second",
      "When pick prices peak and dip through the year",
    ],
  },
  "fantasy-football-playoffs": {
    icon: Trophy,
    hint: "Your odds, the trade deadline and the title run",
    lessons: [
      "What playoff odds mean, with a worksheet for your own record",
      "Luck against points for, and the all-play record",
      "Buy, hold or sell at the deadline, by odds rather than record",
      "Floor when favored, ceiling when you are the underdog",
    ],
  },
  "idp-fantasy-football": {
    icon: Shield,
    hint: "Leagues that start real defenders",
    lessons: [
      "Read your league's defensive scoring before anything else",
      "The same defenders ranked under four scoring systems",
      "Snap share and role repeat; sacks and interceptions swing",
      "Setting up an IDP league, from one flex slot to a full defense",
    ],
  },
  "chopped-league-strategy": {
    // Swords, the same icon the card on /guides carries, so a reader who has
    // seen one surface recognizes the guide on the other.
    icon: Swords,
    hint: "Guillotine leagues, where last place goes home every week",
    lessons: [
      "Chopped, guillotine, death and knockout are one format under seven names",
      "Beat the worst team, not the best one, and draft a floor to do it",
      "What to do with the budget the Tuesday a whole roster hits the wire",
      "The endgame, where money left is measured against players left",
    ],
  },
};

const FALLBACK_GUIDE_DETAIL: HomeGuideDetail = { icon: BookOpen, hint: "" };

function guideDetail(slug: string): HomeGuideDetail {
  return HOME_GUIDE_DETAILS[slug] ?? FALLBACK_GUIDE_DETAIL;
}

/**
 * The date line on a shelf card. A guide that has been rewritten says so,
 * because "updated last week" is the reason to open it again; one that has not
 * carries the day it went up. Both go through lib/datetime.ts, so they are
 * Eastern like every other timestamp on the site.
 */
function guideDateLine(guide: PublishedGuide): { iso: string; label: string } {
  const revised = guide.updatedAt !== guide.publishedAt;
  const iso = revised ? guide.updatedAt : guide.publishedAt;
  return {
    iso,
    label: `${revised ? "Updated" : "Published"} ${formatEasternShortDate(iso)}`,
  };
}

function GuidesSection() {
  const newest = newestPublishedGuide();
  const shelf = PUBLISHED_GUIDES.filter((g) => g.slug !== newest.slug);
  const spotlight = guideDetail(newest.slug);
  const SpotlightIcon = spotlight.icon;
  const newestDate = guideDateLine(newest);

  return (
    <section aria-labelledby="guides-heading" className="ss-page pt-12 md:pt-16">
      <div className="ss-section relative">
        <SectionEyebrow>Learn the game</SectionEyebrow>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <h2
            id="guides-heading"
            className="ss-display text-[28px] sm:text-[32px]"
          >
            Guides written the way a good friend explains it.
          </h2>
          <Link
            href="/guides"
            className="ss-btn ss-btn-outline ss-btn-sm"
          >
            Browse all guides
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* The spotlight: the newest guide, full width, with what is inside it
            beside the pitch rather than under it. */}
        <article
          aria-labelledby="guide-spotlight-heading"
          className="group relative mt-6 focus-within:outline focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus"
        >
          <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
            <div className="flex min-w-0 flex-col">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="ss-tag ss-tag-lamp">
                  Newest guide
                </span>
                <time
                  dateTime={newestDate.iso}
                  className="text-xs text-ink-subtle"
                >
                  {newestDate.label}
                </time>
                <span className="text-xs text-ink-subtle">Free to read</span>
              </div>

              <div className="mt-6 flex items-start gap-4">
                <span
                  aria-hidden="true"
                  className="flex h-12 w-12 shrink-0 items-center justify-center bg-violet text-on-violet"
                >
                  <SpotlightIcon className="h-6 w-6" />
                </span>
                <h3
                  id="guide-spotlight-heading"
                  className="ss-display min-w-0 text-[22px] text-ink sm:text-[24px]"
                >
                  {/* Stretched link: the heading is the accessible name and the
                      whole spotlight is clickable, one tab stop. */}
                  <Link
                    href={`/guides/${newest.slug}`}
                    className="after:absolute after:inset-0 after:content-[''] hover:text-accent focus-visible:outline-none"
                  >
                    {newest.title}
                  </Link>
                </h3>
              </div>

              <p className="mt-4 text-base leading-relaxed text-ink-muted">
                {newest.summary}.
              </p>

              {/* Visual affordance only. The stretched link on the heading is the
                  real control, so this is hidden from assistive tech. */}
              <p
                aria-hidden="true"
                className="mt-6 inline-flex items-center gap-1.5 self-start text-[15px] font-bold underline"
              >
                Read the guide
                <ArrowRight className="h-3.5 w-3.5" />
              </p>
            </div>

            {spotlight.lessons && spotlight.lessons.length > 0 && (
              <div className="min-w-0">
                <p className="ss-label text-ink-subtle">
                  Inside
                </p>
                <ol role="list" className="mt-2 grid">
                  {spotlight.lessons.map((lesson, i) => (
                    <li
                      key={lesson}
                      className="flex items-start gap-3 border-b border-line-soft py-4 text-sm leading-relaxed text-ink"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-accent"
                      >
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span>{lesson}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </article>

        {/* The shelf: every other guide as a card, in register order, which is
            also the order a new reader should take them in. */}
        <div className="mt-12 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h3
            id="guide-shelf-heading"
            className="text-[18px] font-bold text-ink"
          >
            The rest of the shelf
          </h3>
          <dl className="flex flex-wrap items-center gap-2">
            <div className="flex items-baseline gap-2 border border-line px-3 py-1.5">
              <dt className="ss-label text-ink-subtle">
                Guides
              </dt>
              <dd className="font-mono text-sm font-semibold tabular-nums text-accent">
                {PUBLISHED_GUIDES.length}
              </dd>
            </div>
            <div className="flex items-baseline gap-2 border border-line px-3 py-1.5">
              <dt className="ss-label text-ink-subtle">
                Terms defined
              </dt>
              <dd className="font-mono text-sm font-semibold tabular-nums text-violet-ink">
                {TERM_COUNT}
              </dd>
            </div>
            <div className="flex items-baseline gap-2 border border-line px-3 py-1.5">
              <dt className="ss-label text-ink-subtle">
                Cost to read
              </dt>
              <dd className="font-mono text-sm font-semibold text-ink">Free</dd>
            </div>
          </dl>
        </div>

        <ul
          aria-labelledby="guide-shelf-heading"
          role="list"
          className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
        >
          {shelf.map((guide) => {
            const detail = guideDetail(guide.slug);
            const Icon = detail.icon;
            const date = guideDateLine(guide);
            return (
              <li key={guide.slug} className="flex">
                <Link
                  href={`/guides/${guide.slug}`}
                  className="group flex w-full flex-col gap-3 border-t border-line-soft py-4"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-10 w-10 shrink-0 items-center justify-center border border-line"
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="flex flex-1 flex-col gap-2">
                    <span className="block text-base font-semibold leading-snug text-ink transition-colors group-hover:text-accent">
                      {guide.title}
                    </span>
                    <span className="block text-sm leading-relaxed text-ink-muted">
                      {detail.hint || `${guide.summary}.`}
                    </span>
                  </span>
                  <span className="mt-1 flex items-center justify-between gap-3">
                    <time
                      dateTime={date.iso}
                      className="text-xs text-ink-subtle"
                    >
                      {date.label}
                    </time>
                    <ArrowRight
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-ink-subtle transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-accent motion-reduce:transition-none"
                    />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/* ---------- Founder ---------- */

/**
 * Who builds the site, and why it reads the way it does. Written in Michael's
 * own voice, first person, because a homepage that talks ABOUT its founder in
 * the third person reads like a press release and this is a one-person site.
 *
 * Every claim here is one the about page or the author page already makes:
 * twenty seasons since 2006, blind, NVDA every day, the four build rules.
 * Nothing is invented for the homepage, so the three pages cannot disagree
 * about the person behind the byline.
 *
 * It sits low on the page on purpose. A first-time visitor wants the tools; a
 * visitor who has scrolled this far is asking who made them and whether to
 * trust the numbers, and that is the question this answers.
 */

type BuildRule = { icon: LucideIcon; title: string; body: string };

const BUILD_RULES: BuildRule[] = [
  {
    icon: Accessibility,
    title: "Real HTML first",
    body: "A button is a button and a table is a table. I use ARIA to fill the gaps HTML cannot express, never the other way round.",
  },
  {
    icon: Keyboard,
    title: "Everything works by keyboard",
    body: "Every control is reachable without a mouse, and I never remove a focus ring without putting a replacement in its place.",
  },
  {
    icon: Smartphone,
    title: "Nothing is dropped on a phone",
    body: "When a table will not fit, the row restacks. I never hide a column to make the layout easier.",
  },
  {
    icon: Eye,
    title: "Color never carries meaning alone",
    body: "Every colored state is paired with words, so a verdict reads the same by ear as it looks on the page.",
  },
];

function FounderSection() {
  return (
    <section aria-labelledby="founder-heading" className="ss-page pt-12 md:pt-16">
      <div className="ss-section">
        <div
          className="relative"
        >

          <div className="relative grid gap-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-12">
            {/* The story. */}
            <div className="min-w-0">
              <SectionEyebrow>
                A note from the guy who built this
              </SectionEyebrow>
              <h2
                id="founder-heading"
                className="ss-display mt-2 text-[28px] sm:text-[32px]"
              >
                Hi, I&apos;m Michael. I built the fantasy site I couldn&apos;t
                find anywhere else.{" "}
                <span className="ss-mark">It reads by ear or by eye.</span>
              </h2>
              <p className="mt-6 max-w-2xl text-base leading-relaxed text-ink-muted">
                I&apos;ve played fantasy football since 2006, twenty seasons of
                redraft, dynasty, superflex and tight end premium. I&apos;m also
                blind, and I run every one of my leagues with a screen reader.
                For most of those years the tools everyone else loved were the
                thing standing between me and my own lineup.
              </p>
              <div className="mt-6 max-w-2xl border-l-2 border-line pl-6">
                <p className="text-base leading-relaxed text-ink sm:text-lg">
                  Every app I tried had friction sighted users never notice:
                  stats trapped inside an unlabeled chart, filters you can only
                  reach with a mouse, player news that updates silently. At some
                  point I stopped waiting for somebody else to fix it.
                </p>
              </div>
              <p className="mt-6 max-w-2xl text-base leading-relaxed text-ink-muted">
                So every screen here is written as real HTML first, then driven
                with a keyboard and a screen reader before it ships, and a
                number sounds the same as it looks. If you can see just fine,
                you still get something out of that: a site that works by ear
                has nothing hiding in a chart, so it is faster for everyone.
                Come find me in{" "}
                <Link
                  href="/join"
                  className="ss-link font-semibold text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  the Discord
                </Link>
                , I&apos;m in there too.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/author/michael"
                  className="ss-btn"
                >
                  More about me
                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href="/about"
                  className="ss-btn ss-btn-outline"
                >
                  <Accessibility aria-hidden="true" className="h-3.5 w-3.5" />
                  How I build for accessibility
                </Link>
              </div>
            </div>

            {/* The person, and the rules. */}
            <div className="min-w-0">
              <div className="flex items-center gap-6">
                <AuthorPortrait size={96} className="shrink-0" />
                {/* Each pair is one div holding a dt then a dd, with the icon
                    inside the dt, the same shape lineup-summary.tsx uses. A div
                    between the dl and the pair is not a valid dl child. */}
                <dl className="grid min-w-0 flex-1 gap-3">
                  <div className="min-w-0">
                    <dt className="ss-label flex items-center gap-1.5 text-ink-subtle">
                      <Trophy
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-accent"
                      />
                      Seasons
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-ink">
                      Twenty, since 2006
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="ss-label flex items-center gap-1.5 text-ink-subtle">
                      <Layers
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-violet-ink"
                      />
                      Format focus
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-ink">
                      Dynasty, superflex and TEP
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="ss-label flex items-center gap-1.5 text-ink-subtle">
                      <Headphones
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-accent"
                      />
                      Reads by
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-ink">
                      Screen reader, every day
                    </dd>
                  </div>
                </dl>
              </div>

              <h3 className="mt-8 text-[18px] font-bold text-ink">
                The rules I ship every screen under
              </h3>
              <ul role="list" className="mt-4 grid gap-6 sm:grid-cols-2">
                {BUILD_RULES.map((rule) => (
                  <BuildRuleCard key={rule.title} rule={rule} />
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function BuildRuleCard({ rule }: { rule: BuildRule }) {
  const Icon = rule.icon;
  return (
    <li className="border-t border-line-soft pt-4">
      <span
        aria-hidden="true"
        className="flex h-9 w-9 items-center justify-center border border-line"
      >
        <Icon className="h-4 w-4" />
      </span>
      <h4 className="mt-3 text-[18px] font-bold text-ink">{rule.title}</h4>
      <p className="mt-1 text-sm leading-relaxed text-ink-muted">{rule.body}</p>
    </li>
  );
}

/* ---------- CTA ---------- */

function CtaSection({
  memberContext,
}: {
  memberContext: Promise<MemberContext>;
}) {
  return (
    <section aria-labelledby="cta-heading">
      <div className="ss-page pt-12 md:pt-16">
        <div
          className="relative"
        >
          {/* Nearly everything below (eyebrow, heading, copy, primary button) reads
              differently for a confirmed member, so the whole block sits behind one
              Suspense boundary rather than three. */}
          <Suspense fallback={<CtaContentFallback />}>
            <CtaContent memberContext={memberContext} />
          </Suspense>
        </div>
      </div>
    </section>
  );
}

async function CtaContent({
  memberContext,
}: {
  memberContext: Promise<MemberContext>;
}) {
  const { isMember } = await memberContext;
  return (
    <div className="relative">
      <SectionEyebrow>
        {isMember ? "Already in the crew" : "Ready when you are"}
      </SectionEyebrow>
      <h2
        id="cta-heading"
        className="ss-display mt-2 text-[28px] sm:text-[32px]"
      >
        {isMember
          ? "You're in the Discord. Now let the tools go to work."
          : "Real people in the Discord, real help on the clock."}
      </h2>
      <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-muted">
        {isMember
          ? "Thanks for being part of the crew, so we'll skip the invite. Our tools are free and ready to use, from live draft help to trade grades and waiver bids. Drafting tonight? Connect your live Sleeper draft and let On The Clock call out your team's needs pick by pick."
          : "Jump into our Discord for free lineup, trade, and draft advice from real fantasy players, no matter how new you are. Drafting tonight? Connect your live Sleeper draft and let On The Clock call out your team's needs pick by pick."}
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <MemberHeroCta
          isMember={isMember}
          size="md"
          memberMode="link"
          memberHref="/tools"
          memberLabel="Explore our fantasy tools"
          memberIcon="tools"
        />
        <Link
          href="/tools/on-the-clock"
          className="ss-btn ss-btn-outline"
        >
          <Timer aria-hidden="true" className="h-3.5 w-3.5" />
          Get live draft help
          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
        </Link>
        {/* A real link to the /donate page, distinct from the header's Donate
            control, which opens the same form in a modal without leaving the
            page. */}
        <Link
          href="/donate"
          className="ss-btn ss-btn-outline"
        >
          <HeartHandshake aria-hidden="true" className="h-3.5 w-3.5" />
          Support the site
        </Link>
        <Link
          href="/about"
          className="inline-flex min-h-11 items-center gap-1.5 px-4 py-3 text-sm font-semibold text-ink-muted hover:text-ink"
        >
          Read about the project
        </Link>
      </div>
    </div>
  );
}

/** Loading placeholder for the CTA block. Reserves roughly the same height as
 *  the real heading + copy + button row (both member and non-member copy run
 *  two to three lines at this width) so the card doesn't jump when it resolves. */
function CtaContentFallback() {
  return (
    <div role="status" className="relative">
      <div aria-hidden="true" className="space-y-3">
        <div className="h-3 w-32 animate-pulse motion-reduce:animate-none bg-ground/60" />
        <div className="h-8 w-full max-w-md animate-pulse motion-reduce:animate-none bg-ground/60" />
        <div className="h-4 w-full max-w-xl animate-pulse motion-reduce:animate-none bg-ground/60" />
        <div className="h-4 w-full max-w-lg animate-pulse motion-reduce:animate-none bg-ground/60" />
        <div className="mt-4 h-11 w-48 animate-pulse motion-reduce:animate-none bg-ground/60" />
      </div>
      <span className="sr-only">Loading membership status</span>
    </div>
  );
}

/* ---------- Shared ---------- */

function SectionEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="ss-kicker">
      {children}
    </p>
  );
}
