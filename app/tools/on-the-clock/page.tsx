import type { Metadata } from "next";
import { pageShareMetadata } from "@/lib/page-og";
import { serializeJsonLd, webApplicationJsonLd } from "@/lib/json-ld";
import Link from "next/link";
import {
  Target,
  Scale,
  ArrowLeftRight,
  ArrowRight,
  Users,
  Receipt,
  TrendingUp,
  Trophy,
  Accessibility,
  type LucideIcon,
} from "lucide-react";
import { currentNflSeason } from "@/lib/sleeper";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { readOnTheClockSettings } from "@/lib/on-the-clock/settings";
import { isSignedIn } from "@/lib/sleeper-handle/resolve";
import { OnTheClockClient } from "./on-the-clock-client";
import { FeatureOffNotice } from "./feature-off-notice";
import { LoadFailedNotice } from "./load-failed-notice";
import { loadRoomProps } from "./load-room-props";
import { parseRoomTarget } from "./room-entry";
import { SignInNotice } from "./sign-in-notice";
import { StartDraftingButton } from "./start-drafting-button";
import { WrittenSections } from "./written-sections";
import { DiscordCtaSection } from "@/components/discord-cta-section";
import { MemberHeroCta } from "@/components/member-hero-cta";
import { isDiscordMember } from "@/lib/discord-membership";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { MockDraftBar } from "@/components/mock-draft/mock-draft-bar";

const META_TITLE = "Live Draft Helper for Sleeper Drafts";
const META_DESCRIPTION =
  "Follows your Sleeper draft live, clears out everyone already taken, and tells you who is worth your pick. Works on a phone, and reads out loud.";

export const metadata: Metadata = {
  alternates: { canonical: "/tools/on-the-clock" },
  title: META_TITLE,
  description: META_DESCRIPTION,
  ...pageShareMetadata({
    key: "on-the-clock",
    title: META_TITLE,
    description: META_DESCRIPTION,
    path: "/tools/on-the-clock",
  }),
};

export const dynamic = "force-dynamic";

/**
 * On The Clock - live-draft helper (PHASE 5: live data wiring). The page is
 * public; the draft room needs an account, so a signed-out reader gets the
 * sign-in notice in its place and the client is never mounted for them.
 *
 * Server shell: resolves the dynamic NFL season, the reader's Sleeper handle
 * gate, and the admin On The Clock settings (feature flag + Realtime toggle +
 * sync cooldown). When the feature is OFF it renders a clean "not enabled yet"
 * state instead of the cockpit. When ON, the client wires the leagues / draft /
 * sync routes and Supabase Realtime.
 *
 * The gate is the whole identity answer, not a prefill: which of the four
 * states this reader is in, the saved handle behind it, and the Sleeper user id
 * saved alongside it. `?username=` still wins over a saved handle (D2), so a
 * shared link opens on the handle it names. `?league=` and `?view=` name the
 * room a reader was in when their session ended, so signing in returns to it.
 *
 * The draft DATA is live (Phase 5). PHASE 6A/6A.2: the available big board is the
 * real FF Beacon ranked board. The value SOURCE is FORCED to FF Beacon and the
 * FORMAT is auto-detected per league from Sleeper (no global source/format
 * selectors); the board is fetched per-league inside the client (the format is
 * known only after a league is selected). Team Need + Trade Analyzer remain
 * sample/mock until Phase 6B/6C.
 */
export default async function OnTheClockPage({
  searchParams,
}: {
  searchParams: Promise<{
    username?: string | string[];
    league?: string | string[];
    view?: string | string[];
  }>;
}) {
  const season = currentNflSeason();

  // Admin settings drive the feature gate, Realtime toggle, and sync cooldown.
  const admin = createAdminClient();
  // Null when the read failed, which is not the same as switched off.
  const settingsRead = await readOnTheClockSettings(admin);
  const settings = settingsRead.ok ? settingsRead.settings : null;

  const params = await searchParams;
  const supabase = await createClient();
  // A guest never gets the room, so nothing is loaded for it. The session read
  // is memoized, and the gate inside loadRoomProps reuses it.
  const room = (await isSignedIn(supabase))
    ? await loadRoomProps(admin, supabase, params.username)
    : null;

  // Confirmed Discord members don't need the "Join our Discord" CTAs; the hero
  // button becomes a scroll-to-draft shortcut and the bottom CTA points them
  // at the rest of the toolkit instead.
  const isMember = await isDiscordMember();

  const webApplicationLd = webApplicationJsonLd({
    name: META_TITLE,
    description: META_DESCRIPTION,
    url: "/tools/on-the-clock",
    category: "SportsApplication",
  });

  return (
    <main id="main">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(webApplicationLd) }}
      />
      <PageBody>
        {/* The hero belongs to the steps before a draft is open, so it is handed
            to the client rather than rendered here. Once you are inside a room,
            the first thing under the breadcrumbs is the room itself, with the
            league name as the page title. Marketing copy above a live draft is
            in the way. */}
        <div id="otc-connect" className="scroll-mt-4">
          {/* The draft room is the one screen on the site that is genuinely
              column-starved: the available players table carries seven or eight
              columns at once and a drafter is reading it under time pressure, so
              it gets the widest measure we allow, and that measure is now the
              whole page's (PageBody width="board") rather than this block's, so
              the written sections below line up with the room instead of
              running past it. Every step BEFORE the room constrains itself with
              its own max-w-3xl / max-w-4xl wrapper inside this one, so the
              connect flow stays narrow and centered and only the room spreads
              out. */}
          <div>
            {settings?.feature.enabled && room && room.handleGate.kind !== "guest" ? (
              <OnTheClockClient
                masthead={<Masthead isMember={isMember} season={season} />}
                defaultSeason={season}
                handleGate={room.handleGate}
                urlViewer={room.urlViewer}
                realtimeEnabled={settings.sync.realtimeEnabled}
                autoRefreshEnabled={settings.sync.autoRefreshEnabled}
                autoRefreshSeconds={settings.sync.autoRefreshSeconds}
                settings={settings}
                reviewOffer={room.reviewOffer}
                readerSourceName={room.readerSourceName}
                decisionSourceName={room.decisionSourceName}
                openTarget={parseRoomTarget(params.league, params.view)}
              />
            ) : (
              <>
                <Masthead isMember={isMember} season={season} />
                <div className="mt-8">
                  {!settings ? (
                    <LoadFailedNotice />
                  ) : settings.feature.enabled ? (
                    <SignInNotice
                      username={params.username}
                      league={params.league}
                      view={params.view}
                    />
                  ) : (
                    <FeatureOffNotice />
                  )}
                </div>
              </>
            )}
          </div>
        </div>
        <FeatureList />
        <p className="mt-8 text-sm leading-relaxed text-ink-muted">
          <Link
            href="/guides/how-ff-beacon-works"
            className="ss-link font-bold text-ink"
          >
            The methodology behind every value on this board
          </Link>
        </p>
        {/* No bar on a live draft. An address that names a room draws none, and
            globals.css hides it once a room is opened without one. */}
        {parseRoomTarget(params.league, params.view).leagueId === null && (
          <div className="otc-mock-bar">
            <MockDraftBar placement="on-the-clock" className="mt-12" />
          </div>
        )}
        <WrittenSections />
      </PageBody>
      <DiscordCtaSection
        eyebrow="Need a hand mid-draft?"
        heading="Stuck on a pick? Real people are watching the clock too."
        body="Drafters in our Discord will help you weigh a pick or a trade while the clock runs, free."
        isMember={isMember}
        memberHeading="Draft handled. See what else FF Beacon can do."
        memberBody="Already in the crew, so no invite. The rest of the toolkit covers the moves after the clock stops."
      />
    </main>
  );
}

const OTC_FEATURES: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: Target, title: "Best pick, live", body: "Best Available and Team Need" },
  { icon: Scale, title: "Trade calculator", body: "Weigh any offer fast" },
  { icon: ArrowLeftRight, title: "Trade builder", body: "Click the board to build a deal" },
  { icon: Users, title: "Every roster", body: "All teams, one view" },
  { icon: Receipt, title: "Trades and moves", body: "Full transaction history" },
  { icon: TrendingUp, title: "Power rankings", body: "Live and league-tuned" },
  { icon: Trophy, title: "Grades and awards", body: "Startup draft recap" },
  { icon: Accessibility, title: "Screen-reader native", body: "Read it or hear it" },
];

function Masthead({ isMember, season }: { isMember: boolean; season: string }) {
  return (
    <div data-otc-intro="">
    <PageMasthead
      eyebrow="Tools"
      title="Your signal on the clock, live draft help by eye or by ear."
      description="Connect your live Sleeper draft. FF Beacon clears out everyone already taken and tells you who is worth your pick."
      stats={[{ label: "Season", value: season, accent: "cyan" }]}
      actions={
        <>
          {/* Mobile-only skip-to-form shortcut for anyone still seeing the
              Discord invite. Members get the same scroll behavior from the
              primary button below (on every breakpoint), so hide it for them
              to avoid a duplicate "Draft Help". */}
          {!isMember && <StartDraftingButton />}

          {/* Short labels on purpose: the hero shows two of these three buttons
              at once, and the longer wording pushed the pair onto two rows at
              phone width. */}
          <MemberHeroCta
            isMember={isMember}
            size="lg"
            memberMode="scroll"
            memberScrollTargetId="otc-connect"
            memberLabel="Draft Help"
            memberIcon="arrow-down"
            joinLabel="Join Discord"
          />
          <Link
            href="/rankings"
            className="ss-btn ss-btn-outline"
          >
            Player Rankings
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        </>
      }
    />
    </div>
  );
}

/**
 * What the tool does, as a plain ruled list below the tool. Every item keeps its
 * title and text; the icon is decorative.
 */
function FeatureList() {
  return (
    <ul role="list" aria-label="What this tool does" className="otc-feature-list mt-12">
      {OTC_FEATURES.map((f) => (
        <li key={f.title} className="otc-feature-item flex items-center gap-3">
          <f.icon aria-hidden="true" className="h-5 w-5 shrink-0 text-ink" />
          <span className="min-w-0">
            <span className="block text-base font-bold leading-snug text-ink">{f.title}</span>
            <span className="mt-0.5 block text-sm leading-snug text-ink-muted">{f.body}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
