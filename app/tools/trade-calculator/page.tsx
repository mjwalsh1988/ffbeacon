import type { Metadata } from "next";
import { Suspense } from "react";
import { LeagueBar } from "@/components/cockpit/league-bar";
import { pageShareMetadata } from "@/lib/page-og";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { loadSignalCheckSettings } from "@/lib/signal-check/settings";
import { FFBEACON_SOURCE_SLUG, supportedFormats } from "@/lib/signal-check/format";
import { resolveFormatSlug, resolveSourceSlug } from "@/lib/preferences";
import { describeSource, getAvailableSources } from "@/lib/source";
import { isSignedIn, loadSavedSleeperHandle } from "@/lib/sleeper-handle/resolve";
import { ACCOUNT_UNREAD_MESSAGE } from "@/lib/sleeper-handle/types";
import { CalculatorSlot } from "./calculator-slot";
import { loadOfferState, publicOffer } from "@/lib/commerce/offer";
import { serializeJsonLd, webApplicationJsonLd } from "@/lib/json-ld";
import type { FormatOption } from "./signal-check-builder";
import { openWorkspaceFor } from "@/components/trade-builder/choose-open-workspace";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { WrittenSections, buildTradeCalculatorFaq } from "./written-sections";
import { DiscordCtaSection } from "@/components/discord-cta-section";
import { MemberHeroCta } from "@/components/member-hero-cta";
import { isDiscordMember } from "@/lib/discord-membership";
import { PageBody } from "@/components/app-shell/page-body";
import {
  DecisionValuesNotice,
  decisionValuesSentence,
} from "@/components/decision-values-notice";
import { DecisionValuesAnnouncement } from "@/components/decision-values-announcement";

export const dynamic = "force-dynamic";

/**
 * WHAT IT IS COMES FIRST, WHAT IT IS CALLED COMES SECOND.
 *
 * Nobody searches for "Signal Check". They search for a trade calculator, and a
 * result is read left to right, in a box that clips around sixty characters. So
 * the head term opens both the title and the description, and the product name
 * follows it in the same breath. The brand is not lost: it is in the title, in
 * the description, in the h1 and in the site suffix the layout appends.
 *
 * The title and the h1 both build the same phrase through buildTradeCalculatorTitle
 * below, fed `settings.publicLabel`, which is admin-editable. `metadata` used to be
 * a static object, evaluated at module scope, unable to await a settings read, so it
 * hard-coded "Signal Check" while the h1 read the live label: the two could drift the
 * moment the label was renamed in admin. generateMetadata reads the same settings
 * loader the page body reads, memoised for a minute (lib/memo-ttl.ts), so this adds
 * no second uncached query.
 */
const META_DESCRIPTION =
  "Free fantasy football trade calculator. Put both sides into Signal Check and get a straight answer: who wins and by how much. Redraft or dynasty.";

function buildTradeCalculatorTitle(featureLabel: string): string {
  return `Fantasy Football Trade Calculator: ${featureLabel}`;
}

export async function generateMetadata(): Promise<Metadata> {
  const admin = createAdminClient();
  const settings = await loadSignalCheckSettings(admin);
  const title = buildTradeCalculatorTitle(settings.publicLabel);
  return {
    alternates: { canonical: "/tools/trade-calculator" },
    title,
    description: META_DESCRIPTION,
    ...pageShareMetadata({
      key: "signal-check",
      title,
      description: META_DESCRIPTION,
      path: "/tools/trade-calculator",
    }),
  };
}

export default async function SignalCheckPage({
  searchParams,
}: {
  searchParams: Promise<{
    format?: string;
    source?: string;
    league?: string | string[];
    username?: string | string[];
    user?: string | string[];
    sync?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const admin = createAdminClient();
  const settings = await loadSignalCheckSettings(admin);
  const formatRows = settings.enabled ? await supportedFormats(admin, settings) : [];
  const formats: FormatOption[] = formatRows.map((f) => ({
    slug: f.slug,
    display: f.display,
    leagueType: f.leagueType,
    allowsPicks: f.allowsPicks,
  }));

  // The inline Sleeper import panel adapts to auth state. We resolve the signed
  // in reader and their saved Sleeper handle here so the panel can open straight
  // into the league picker (or the save-handle step) without a round trip.
  //
  // The handle comes from the one resolver (D1). This page has no `?username=`
  // path: the import reads the SAVED handle server-side on every call, so a
  // link that named someone else's handle would not change what it imports.
  const cookieClient = await createClient();
  const signedIn = await isSignedIn(cookieClient);
  let accountUnread = false;
  const savedHandle = await loadSavedSleeperHandle(cookieClient, {
    onReadFailed: () => void (accountUnread = true),
  });
  const savedUsername = savedHandle?.username ?? null;

  // The builder opens on the format the reader already has selected in the
  // site header, so the trade is priced on their own scale without them being
  // asked a question they have answered elsewhere. The chip in the toolbar
  // shows which one is in force and changes it in two clicks.
  //
  // A header format Signal Check cannot price (inactive, or admin-disabled)
  // falls back to the first supported format rather than opening on nothing:
  // the tool is unusable without one, and the chip makes the choice visible.
  // `initialFormatFromHeader` is what separates the two cases for the copy.
  const formatResolution = await resolveFormatSlug(cookieClient, params.format);
  const headerFormatSupported = formats.some((f) => f.slug === formatResolution.slug);
  const initialFormatSlug = headerFormatSupported
    ? formatResolution.slug
    : (formats[0]?.slug ?? "");

  const initialFormatFromHeader = headerFormatSupported && formatResolution.origin !== "default";

  // THE SOURCE IS NOT THE READER'S HERE, AND THE PAGE SAYS SO. Signal Check
  // prices every trade on FF Beacon values (lib/signal-check/format.ts), because
  // the verdict is ours. That is a deliberate exception to the source toggle,
  // so the reader is told which values these are, and told their own chosen
  // source is not used whenever it is a different one.
  // The Trade Review is offered under a result. The offer is one memoized read,
  // narrowed to what a client component may hold; a store that is closed, or a
  // placement switched off in admin, gives null and nothing renders.
  const [sourceResolution, registry, offerState] = await Promise.all([
    resolveSourceSlug(cookieClient, params.source),
    getAvailableSources(cookieClient),
    loadOfferState(admin),
  ]);
  // The Trade Review orders on a SAVED result, and a save is a share link's row,
  // so the offer is withheld when share links are switched off.
  const reviewOffer = settings.shareLinksEnabled ? publicOffer(offerState, "trade-calculator") : null;
  const beaconValuesName = describeSource(registry, FFBEACON_SOURCE_SLUG);
  const readerSourceName =
    sourceResolution.slug && sourceResolution.slug !== FFBEACON_SOURCE_SLUG
      ? describeSource(registry, sourceResolution.slug)
      : null;

  // With the saved account unread, the import panel would ask the reader to sign
  // in or save a username, so it is left out and a line says why.
  const importsOn = settings.enabled && settings.sleeperImportsEnabled;
  const showImport = importsOn && !accountUnread;

  // Confirmed Discord members skip the invite: the hero button scrolls to the
  // builder and the bottom CTA points them at the rest of the toolkit.
  const isMember = await isDiscordMember();
  const { oneBuilder } = (await loadSiteLayout()).cockpit;
  const Workspace = openWorkspaceFor(oneBuilder);
  const workspaceProps = {
    formats,
    minLength: settings.autocompleteMinLength,
    initialFormatSlug,
    initialFormatFromHeader,
    showImport,
    signedIn,
    initialUsername: savedUsername,
    reviewOffer,
  };

  // The FAQPage block mirrors the written FAQ verbatim, built from the same
  // buildTradeCalculatorFaq(settings) the visible section renders, so the
  // structured data can never claim to answer a question the page does not
  // actually show. Matches the house pattern at
  // app/guides/fantasy-football-terms/page.tsx.
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: buildTradeCalculatorFaq(settings).map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };

  const webApplicationLd = webApplicationJsonLd({
    name: buildTradeCalculatorTitle(settings.publicLabel),
    description: META_DESCRIPTION,
    url: "/tools/trade-calculator",
    category: "SportsApplication",
  });

  return (
    <main id="main">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(webApplicationLd) }}
      />
      <PageBody>
        <div className="pb-6 pt-6">
          <p className="ss-kicker">Tools</p>
          <h1
            id="page-masthead-title"
            className="ss-display mt-2 text-[clamp(44px,6vw,84px)]"
          >
            {buildTradeCalculatorTitle(settings.publicLabel)}
          </h1>
        </div>
        {/* The league bar (CK-T143): the plain strip only. Nothing at all for
            a guest, a member with no current league, or with the member home
            switch off. */}
        <Suspense fallback={null}>
          <LeagueBar tradeLine />
        </Suspense>

        <section
          id="signal-check-builder-section"
          aria-labelledby="builder-heading"
          className="scroll-mt-24"
        >
          {/* The 90rem cap that used to live here is now the page's column, so
              the builder, the explainer and the methodology line below it share
              one measure instead of three. The reason for the cap is unchanged:
              past about 90rem the two sides of a trade drift far enough apart
              that comparing them means moving your head. */}
          <div>
            <h2 id="builder-heading" className="sr-only">
              Build a trade
            </h2>

            {!settings.enabled || formats.length === 0 ? (
              <p
                role="status"
                className="py-6 text-sm text-ink-muted"
              >
                {settings.publicLabel} is not available right now. Please check back soon.
              </p>
            ) : (
              <>
              {importsOn && accountUnread && (
                <p role="alert" className="mb-6 max-w-[65ch] text-base leading-relaxed text-ink">
                  {ACCOUNT_UNREAD_MESSAGE} Importing a trade from Sleeper is not available until then.
                </p>
              )}
              {/* A reader on another source gets the fuller notice under the
                  builder instead, so it is said once. */}
              {readerSourceName ? null : (
                <p className="mb-6 text-sm leading-relaxed text-ink-muted">
                  Every trade here is priced on {beaconValuesName} values.
                </p>
              )}
              <DecisionValuesAnnouncement
                sentence={decisionValuesSentence(beaconValuesName, readerSourceName)}
              >
              {/* With the switch off the league address parameters are ignored. */}
              {oneBuilder === true ? (
                <Suspense
                  fallback={
                    <p role="status" className="py-6 text-sm text-ink-muted">
                      Loading the trade builder.
                    </p>
                  }
                >
                  <CalculatorSlot
                    params={params}
                    savedHandle={savedHandle}
                    Workspace={Workspace}
                    workspaceProps={workspaceProps}
                  />
                </Suspense>
              ) : (
                <Workspace {...workspaceProps} />
              )}
              </DecisionValuesAnnouncement>
              <DecisionValuesNotice
                decisionSourceName={beaconValuesName}
                readerSourceName={readerSourceName}
                className="mt-6"
              />
              </>
            )}
          </div>
        </section>

        <Masthead
          featureLabel={settings.publicLabel}
          resultLabel={settings.resultLabel}
          isMember={isMember}
        />

        <WrittenSections settings={settings} />

        <p className="mt-12 text-sm leading-relaxed text-ink-muted">
          <Link
            href="/guides/how-ff-beacon-works"
            className="ss-link"
          >
            How FF Beacon's values and projections are built, site-wide
          </Link>
        </p>
      </PageBody>
      <DiscordCtaSection
        eyebrow="Not sure about the verdict?"
        heading="Get a second opinion before you hit send."
        body="A Beacon Verdict is a great starting point, but our Discord is full of real managers who will sanity-check any trade with you for free. Curious how the values behind it are built? Read about FF Beacon."
        isMember={isMember}
        memberHeading="Verdict in hand? Put the rest of the toolkit to work."
        memberBody="You're already in the crew, so skip the invite. Explore the other free FF Beacon tools to keep building a smarter roster."
      />
    </main>
  );
}

function Masthead({
  featureLabel,
  resultLabel,
  isMember,
}: {
  featureLabel: string;
  resultLabel: string;
  isMember: boolean;
}) {
  // The h1 leads with what the tool IS and names it second, matching the meta
  // title above. A reader searching for a trade calculator does not know this
  // one is called Signal Check, so the words they typed are the first thing on
  // the page they land on, and the name is right beside them.
  //
  // The description then does the explaining, which is what it is for. It says
  // the name again rather than repeating "fantasy football trade calculator":
  // the phrase is already in the title, the description and the heading, and a
  // fourth run of it would read like it was written for a crawler.
  return (
    <section aria-label="About this tool" className="mt-12 border-t border-line pt-6">
      <p className="max-w-[820px] text-[17px] leading-normal text-ink">
        {`Add players and draft picks to each side. ${featureLabel} weighs them with FF Beacon Values for your league format and returns the ${resultLabel}: who wins, the margin, and a plain-language reason, with no guesswork.`}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <MemberHeroCta
          isMember={isMember}
          size="lg"
          memberMode="scroll"
          memberScrollTargetId="signal-check-builder-section"
          memberLabel="Build Trade"
          memberIcon="arrow-down"
          joinLabel="Join Discord"
        />
        <Link href="/rankings" className="ss-btn ss-btn-outline">
          Player Rankings
          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
        </Link>
      </div>
      <ul
        role="list"
        aria-label="How Signal Check works"
        className="mt-6 grid gap-x-12 sm:grid-cols-3"
      >
        <HeroBullet title="FF Beacon Values" body="One trusted value scale, weighted for your format." />
        <HeroBullet title="Transparent reasons" body="Every adjustment is traced, not hand-waved." />
        <HeroBullet title="Shareable verdicts" body="Freeze a result and share a clean public link." />
      </ul>
    </section>
  );
}

function HeroBullet({ title, body }: { title: string; body: string }) {
  return (
    <li className="border-t border-line-soft py-3.5">
      <p className="font-bold text-ink">{title}</p>
      <p className="mt-1 text-[15px] leading-relaxed text-ink-muted">{body}</p>
    </li>
  );
}
