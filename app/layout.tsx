import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Big_Shoulders, Martian_Mono, Schibsted_Grotesk } from "next/font/google";
import { EDITION_THEME_COLOR } from "@/lib/edition";
import { readEdition } from "@/lib/edition-server";
import { EditionProvider } from "@/components/edition/edition-provider";
import { MeasuredSpeedInsights } from "@/components/measured-speed-insights";
import { SITE } from "@/lib/site";
import { GA_MEASUREMENT_ID, isGoogleAnalyticsEnabled } from "@/lib/analytics";
import { readAnalyticsState } from "@/lib/analytics-consent-server";
import { GoogleAnalyticsHead } from "@/components/google-analytics";
import { GoogleAnalyticsLibrary } from "@/components/google-analytics-library";
import { AnalyticsEvents } from "@/components/analytics-events";
import {
  organizationJsonLd,
  serializeJsonLd,
  websiteJsonLd,
} from "@/lib/json-ld";
import { SiteHeader } from "@/components/site-header";
import { SuspendedStrip } from "@/components/suspended-strip";
import { PolicyNoticeSlot } from "@/components/policy-notice-slot";
import { SiteFooterFallback, SiteFooterWithLayout } from "@/components/site-footer";
import { DiscordCta } from "@/components/discord-cta";
import { SignalGuideMount } from "@/components/signal-guide/signal-guide-mount";
import { RouteScrollReset } from "@/components/route-scroll-reset";
import { AppShell } from "@/components/app-shell/app-shell";
import { PageFrame } from "@/components/app-shell/page-frame";
import { FragmentFocus } from "@/components/fragment-focus";
import { SectionSubnavSlot } from "@/components/app-shell/section-subnav-slot";
import { SectionSubnavFallback } from "@/components/app-shell/section-subnav";
import { RailSectionsProvider } from "@/components/app-shell/rail-sections";
import { BreadcrumbLabelProvider } from "@/components/app-shell/breadcrumb-label";
import { MobileNavProvider } from "@/components/app-shell/sidebar-state";
import { MobileTabBar } from "@/components/mobile-tab-bar";
import { MobileTabBarSlot } from "@/components/mobile-tab-bar-slot";
import { BOOKMARK_BAR_INIT_SCRIPT } from "@/components/bookmarks/collapsed-script";
import {
  BookmarkBarSlot,
  BookmarkToggleSlot,
} from "@/components/bookmarks/bookmark-slots";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "FF Beacon",
    template: "%s | FF Beacon",
  },
  description: "Your signal through the fantasy noise.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://ffbeacon.com"),
  // Site-wide preview permissions (docs/seo-audit/seo-audit-and-plan.md, finding
  // B06). max-image-preview:large is what lets Google show a page with a large
  // image in Discover and other image-led results; before this, only the pages
  // that set it themselves (Brief articles and the guides) were eligible.
  // max-snippet -1 lifts the snippet length cap.
  //
  // Deliberately no index or follow here. Both are what a crawler assumes when
  // nothing says otherwise, so listing them changes nothing, and leaving them out
  // means a not-found branch that Next marks noindex never carries a
  // contradicting "index" beside it. On the general robots tag rather than
  // googleBot only, because Bing honors max-image-preview and max-snippet too.
  //
  // Next merges metadata shallowly, so a page or layout that sets its own
  // `robots` replaces this whole object: every noindex route (leagues, admin,
  // the Brief player archive, thin articles) keeps exactly the directives it
  // sets. A page must omit the key rather than set it to undefined, or it wipes
  // this default.
  robots: {
    "max-image-preview": "large",
    "max-snippet": -1,
    "max-video-preview": -1,
  },
  // Google AdSense site ownership, as the meta tag (2026-11-13). AdSense offers
  // three ways to connect a site: this tag, the ad script, or ads.txt. The site
  // had ads.txt alone, and AdSense reported that file "Not found" while Vercel's
  // bot checkpoint stood in front of it. The tag rides on every page's own HTML,
  // loads nothing from Google and sets no cookie, so it adds a second route to
  // verification without serving an ad before the site is approved. The id is
  // the publisher id in public/ads.txt; change one and change the other.
  // Next merges metadata shallowly, so a page that sets its own `other`
  // replaces this object and drops the tag. No page does today.
  other: {
    "google-adsense-account": "ca-pub-6888936505618934",
  },
  // Favicons live in /public/img. We explicitly enumerate them so Next.js
  // never falls back to its starter favicon (which still ships as a stale
  // app/favicon.ico when scaffolded) and so browsers pick the highest-
  // fidelity variant they support: PNG first, then ICO.
  //
  // There is deliberately no SVG entry. The file that used to sit here was an
  // SVG wrapper around a base64 PNG, 1.78 MB of it, and being listed first it
  // was what every modern browser downloaded on a first visit. The 5 kB
  // 96 px mark below is the same artwork at the size a tab actually draws.
  icons: {
    icon: [
      { url: "/img/ff-beacon-mark-96.png", sizes: "96x96", type: "image/png" },
      { url: "/img/favicon.ico", sizes: "any" },
    ],
    shortcut: ["/img/favicon.ico"],
    apple: [{ url: "/img/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  // Default share card for any page that sets no openGraph of its own
  // (/privacy, /terms, the not-found branch of the share page). Next merges
  // metadata shallowly per key, so a page that sets its own openGraph.images
  // does not see this one; a page that sets openGraph without images loses
  // this default image entirely rather than falling back to it, which is
  // why every page that carries a share card sets its own images.
  openGraph: {
    title: SITE.name,
    description: "Your signal through the fantasy noise.",
    url: SITE.url,
    siteName: SITE.name,
    type: "website",
    locale: "en_US",
    images: [
      {
        url: `${SITE.url}/api/og/page/home`,
        width: 1200,
        height: 630,
        alt: "FF Beacon, your signal through the fantasy noise",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE.name,
    description: "Your signal through the fantasy noise.",
    images: [`${SITE.url}/api/og/page/home`],
  },
};

/**
 * The three Signal Sheet faces, each with one job. Big Shoulders (Google's
 * current name for Big Shoulders Display) at 900 for headlines, verdicts,
 * grades and rank numerals; Schibsted Grotesk for all reading text and UI;
 * Martian Mono for figures, tags and small labels.
 *
 * The files are saved in assets/site-fonts, and a change here needs a change
 * there (see responses.cjs).
 */
const displayFont = Big_Shoulders({
  subsets: ["latin"],
  weight: ["900"],
  variable: "--font-display",
  display: "swap",
  // Next has no fallback metrics for this family and says so on every build.
  // The size-matched stand-in is "Big Shoulders Fallback" in app/globals.css.
  adjustFontFallback: false,
});

const bodyFont = Schibsted_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-body",
  display: "swap",
});

const monoFont = Martian_Mono({
  subsets: ["latin"],
  weight: ["400", "600"],
  variable: "--font-mono",
  display: "swap",
});

/** The browser's own chrome takes the ground of the edition being served. */
export async function generateViewport(): Promise<Viewport> {
  return { themeColor: EDITION_THEME_COLOR[await readEdition()] };
}

/**
 * Two awaits, and only these: the edition cookie, and the headers and cookie
 * that say whether analytics may run. Both are request-scoped reads with no
 * network round trip. The edition is an attribute of the root element and must
 * be in the first byte of HTML, or the page would paint in one edition and flip
 * to the other. The analytics answer is written into a script in <head> that
 * runs before Google's tag.
 *
 * Nothing else may be awaited in this body. A session or database read here
 * would block React from descending into `children`, putting that read in
 * front of every page's own data fetching instead of alongside it. Both async
 * pieces of chrome, the header and the footer, are children for that reason.
 */
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Production only; see lib/analytics.ts.
  const googleAnalytics = isGoogleAnalyticsEnabled();
  const [edition, analytics] = await Promise.all([readEdition(), readAnalyticsState()]);
  return (
    <html
      lang="en"
      // Night unless the reader chose day. Every color variable hangs from
      // this attribute (app/globals.css). The switch changes it in the
      // browser, which `suppressHydrationWarning` below already allows for.
      data-edition={edition}
      // The server says open, and the blocking script below minimizes the
      // bookmark bar before paint for anyone who had. That is a deliberate
      // server/client difference on this one attribute, which is what
      // `suppressHydrationWarning` is for.
      data-bookmark-bar="open"
      suppressHydrationWarning
      className={`${displayFont.variable} ${bodyFont.variable} ${monoFont.variable}`}
    >
      <head>
        {/* Re-applies whether the bookmark bar is minimized before the first
            paint, so it does not snap shut once React hydrates. See
            components/bookmarks/collapsed-script.ts, and its warning about
            "use client": nothing in this <head> may come from a client file. */}
        <script dangerouslySetInnerHTML={{ __html: BOOKMARK_BAR_INIT_SCRIPT }} />
        {/* Points an agent at the machine-readable description of the site, the
            way llms.txt v2 recommends. `describedby` is a registered link
            relation (IANA), so this is the standard mechanism rather than an
            invented one, and it costs one tag on a page a crawler already has.
            The corpus itself is linked from inside that file.

            No `type`: the body is markdown but the route serves it as
            text/plain, which is what the llms.txt convention specifies and what
            crawlers expect. Advertising text/markdown here would promise a
            content type the response does not carry. */}
        <link rel="describedby" href={`${SITE.url}/llms.txt`} />
        {/* Organization and WebSite entity schema, once for the whole site.
            No SearchAction: the site search is a command palette with no
            query-string URL to point one at. See lib/json-ld.ts. */}
        <script
          type="application/ld+json"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd([organizationJsonLd(), websiteJsonLd()]),
          }}
        />
        <GoogleAnalyticsHead
          measurementId={googleAnalytics ? GA_MEASUREMENT_ID : null}
          startsOn={analytics.startsOn}
        />
      </head>
      <body className="font-sans antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-ink focus:px-4 focus:py-3 focus:font-bold focus:text-ground"
        >
          Skip to main content
        </a>
        <EditionProvider initial={edition}>
        {/* Route changes must land the reader at the top of the new page. See
            components/route-scroll-reset.tsx for why the App Router does not
            reliably do this on its own. */}
        <RouteScrollReset />
        <MobileNavProvider>
          <RailSectionsProvider>
            <BreadcrumbLabelProvider>
            <PageFrame>
              <SiteHeader />
              {/* Its own boundary, so no page waits for it. */}
              <Suspense fallback={null}>
                <SuspendedStrip />
              </Suspense>
              {/* The privacy and terms change notice. It reads one cookie. */}
              <Suspense fallback={null}>
                <PolicyNoticeSlot />
              </Suspense>
              {/* The bookmark bar, full width directly under the masthead, the
                  way a browser draws one. Its own boundary: it needs an auth
                  read, and nothing else on the page waits for it. Renders
                  nothing for a signed-out reader, on a handheld, or for anyone
                  who has saved no pages. */}
              <Suspense fallback={null}>
                <BookmarkBarSlot />
              </Suspense>
              <AppShell
                siteUrl={SITE.url}
                bookmarkAction={
                  <Suspense fallback={null}>
                    <BookmarkToggleSlot />
                  </Suspense>
                }
                // The section sub menu: its own boundary, because the tree it
                // shows is cut down to the viewer and that needs the auth read.
                // The fallback holds its place on routes that will have one.
                subnav={
                  <Suspense fallback={<SectionSubnavFallback />}>
                    <SectionSubnavSlot />
                  </Suspense>
                }
              >
                {children}
                <FragmentFocus />
              </AppShell>
              {/* The Tools column follows the admin-edited menu order. Its own
                  boundary, so the settings read never holds up the page above
                  it; the fallback is an empty block of the footer's size. */}
              <Suspense fallback={<SiteFooterFallback />}>
                <SiteFooterWithLayout />
              </Suspense>
              {/* Phone only: the five-tab bar, fixed to the bottom, with a
                  spacer so the footer is never covered. Its own boundary: the
                  Home tab's label depends on the viewer, and that needs the
                  auth read. The fallback is the bar itself with its default
                  label, so it is on screen from the first paint. */}
              <Suspense fallback={<MobileTabBar />}>
                <MobileTabBarSlot />
              </Suspense>
            </PageFrame>
            </BreadcrumbLabelProvider>
          </RailSectionsProvider>
        </MobileNavProvider>
        <DiscordCta />
        <SignalGuideMount />
        </EditionProvider>
        {/* Real-user Web Vitals. Page views alone cannot say whether a change
            made the site faster for anyone who is not on the office wifi. */}
        <MeasuredSpeedInsights />
        {/* Google Analytics is the site's only page-view analytics. Vercel
            Analytics ran beside it until 2026-10-24 and was removed because it
            duplicated GA's page counts, cost a script and a beacon on every
            view, and billed its events against the Vercel plan. */}
        {googleAnalytics && (
          <>
            <GoogleAnalyticsLibrary measurementId={GA_MEASUREMENT_ID} />
            <AnalyticsEvents />
          </>
        )}
      </body>
    </html>
  );
}
