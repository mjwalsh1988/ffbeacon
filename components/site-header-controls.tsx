import { Suspense } from "react";
import Link from "next/link";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { loadBeamSettings } from "@/lib/beam/settings";
import { starterExamples } from "@/lib/beam/examples";
import { DEFAULT_FORMAT_SLUG } from "@/lib/site";
import {
  readCookieSlug,
  SOURCE_COOKIE,
  FORMAT_COOKIE,
} from "@/lib/preferences";
import type { FormatLike } from "@/lib/format-fallback";
import { getActiveFormats, getAvailableSources, pickDefaultSource } from "@/lib/source";

import { type FormatOption } from "@/components/format-toggle";
import { type SourceOption } from "@/components/source-toggle";
import { SITE_TIME_ZONE } from "@/lib/datetime";
import { EditionSwitch } from "@/components/edition/edition-switch";
import { HeaderBrand } from "@/components/header-shell";
import { Masthead } from "@/components/app-shell/masthead";
import { SiteSearch } from "@/components/site-search";
import { PreferencesMenu } from "@/components/preferences-menu";
import { AppMobileNav } from "@/components/app-shell/app-mobile-nav";
import { buildNavTree } from "@/lib/nav-tree";
import { getNavViewer } from "@/lib/nav-viewer";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { BeamLauncherLazy } from "@/components/beam/lazy";
import { BookmarksLauncherSlot } from "@/components/bookmarks/bookmark-slots";
import { isHandheldRequest } from "@/lib/device";
import { DonateLauncher } from "@/components/donate/donate-launcher";
import { stripeConfigured } from "@/lib/donate/stripe";

/**
 * Everything in the header that needs a database or auth read: the format and
 * source toggles, search, Ask BEAM, donate, and the signed-in/signed-out
 * account controls (including the mobile nav trigger, since its drawer needs
 * the same nav tree and viewer state). Split out of components/site-header.tsx
 * (PERF-T021) so the brand cell and rail toggle can paint before any of this
 * resolves: this component is rendered inside a Suspense boundary, and the
 * slowest read here is the per-reader auth round trip in getNavViewer, which
 * cannot be memoised the way the format/source/settings reads can.
 */
async function loadHeaderData(): Promise<{
  formats: FormatOption[];
  allFormats: FormatLike[];
  sources: SourceOption[];
  isAuthenticated: boolean;
  isAdmin: boolean;
  preferredFormatSlug: string | null;
  preferredSourceSlug: string | null;
  defaultSourceSlug: string | null;
  /**
   * Null means no Ask BEAM button: the feature is switched off, its settings
   * could not be read, or this is a handheld, where it is not offered at all and
   * the settings row is never read.
   */
  beamStarters: string[] | null;
}> {
  try {
    const supabase = await createClient();
    // Cached helpers: page-level callers share these Promises with us.
    // BEAM settings ride along in the same wave: the starter questions in the
    // panel are generated from the capabilities that are actually switched on,
    // so one an admin disables stops being advertised in the same request
    // rather than at the next deploy.
    // The session and the saved defaults come from getNavViewer, which the root
    // layout also calls. It is React-cached, so the two of us share one auth
    // round trip and one user_preferences read per render rather than each
    // making our own.
    // Ask BEAM is a desktop feature (see lib/device.ts). On a handheld its
    // settings row is not read at all: the launcher is not rendered there, so
    // the read would buy nothing.
    const isHandheld = await isHandheldRequest();
    const [formats, sources, viewer, beamSettings] = await Promise.all([
      getActiveFormats(supabase),
      getAvailableSources(supabase),
      getNavViewer(),
      isHandheld ? Promise.resolve(null) : loadBeamSettings(createAdminClient()),
    ]);

    let preferredFormatSlug: string | null = null;
    let preferredSourceSlug: string | null = null;
    const isAdmin = viewer.isAdmin;
    if (viewer.isAuthenticated) {
      if (viewer.defaultFormatConfigId) {
        const match = formats.find((f) => f.id === viewer.defaultFormatConfigId);
        if (match) preferredFormatSlug = match.slug;
      }
      if (viewer.defaultSourceSlug) {
        const match = sources.find((s) => s.slug === viewer.defaultSourceSlug);
        if (match) preferredSourceSlug = match.slug;
      }
    }

    if (!preferredFormatSlug) {
      const cookieFormat = await readCookieSlug(FORMAT_COOKIE);
      if (cookieFormat && formats.some((f) => f.slug === cookieFormat)) {
        preferredFormatSlug = cookieFormat;
      }
    }
    if (!preferredSourceSlug) {
      const cookieSource = await readCookieSlug(SOURCE_COOKIE);
      if (cookieSource && sources.some((s) => s.slug === cookieSource)) {
        preferredSourceSlug = cookieSource;
      }
    }

    const allFormats: FormatLike[] = formats.map((f) => ({
      slug: f.slug,
      display_name: f.display_name,
      league_type: f.league_type,
      scoring_type: f.scoring_type,
      is_superflex: f.is_superflex,
      display_order: f.display_order,
    }));

    return {
      formats: formats.map(({ id, slug, display_name, is_default }) => ({
        id,
        slug,
        display_name,
        is_default,
      })) as FormatOption[],
      allFormats,
      sources: sources as SourceOption[],
      isAuthenticated: viewer.isAuthenticated,
      isAdmin,
      preferredFormatSlug,
      preferredSourceSlug,
      defaultSourceSlug: pickDefaultSource(sources),
      beamStarters: beamSettings?.feature.enabled
        ? starterExamples(beamSettings.capabilities.disabled, 4)
        : null,
    };
  } catch {
    return {
      formats: [],
      allFormats: [],
      sources: [],
      isAuthenticated: false,
      isAdmin: false,
      preferredFormatSlug: null,
      preferredSourceSlug: null,
      defaultSourceSlug: null,
      beamStarters: null,
    };
  }
}

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  timeZone: SITE_TIME_ZONE,
});

const TEXT_CONTROL =
  "inline-flex min-h-[44px] items-center text-base font-bold text-ink no-underline hover:text-accent";

export async function SiteHeaderControls() {
  const {
    formats,
    allFormats,
    sources,
    isAuthenticated,
    isAdmin,
    preferredFormatSlug,
    preferredSourceSlug,
    defaultSourceSlug,
    beamStarters,
  } = await loadHeaderData();
  const initialFormatSlug = preferredFormatSlug ?? DEFAULT_FORMAT_SLUG;
  // Mirror lib/preferences.ts resolveSourceSlug: a saved preference wins, else
  // the DB-backed site-wide default (source_registry.is_default), else the first
  // source in display order. No hardcoded default slug.
  const initialSourceSlug =
    preferredSourceSlug ?? defaultSourceSlug ?? sources[0]?.slug ?? null;
  const fallbackFormats: FormatOption[] = formats.length
    ? formats
    : [
        { id: "fallback", slug: DEFAULT_FORMAT_SLUG, display_name: "Redraft PPR", is_default: true },
      ];

  // What does the resolved source support? Used to gate the Format dropdown.
  // Filtered on the server: the tree names every admin route, and the masthead
  // and the drawer are client components.
  const [navViewer, siteLayout] = await Promise.all([getNavViewer(), loadSiteLayout()]);
  const navSections = buildNavTree(navViewer, siteLayout);

  const activeSource = sources.find((s) => s.slug === initialSourceSlug) ?? null;
  const supportedFormatSlugs = activeSource?.supported_format_slugs ?? null;

  const preferencesProps = {
    formats: fallbackFormats,
    initialFormatSlug,
    sources,
    initialSourceSlug,
    allFormats,
    supportedFormatSlugs,
  };

  return (
    <>
      {/* Desktop strip: the date on the left (Eastern time), the format and
          value source in force and the edition switch on the right. No week
          number: the only current-week source in the codebase is a Sleeper
          request, which the header must not add to every page. */}
      <div className="band ss-label hidden lg:block">
        <div className="ss-chrome flex flex-wrap items-center justify-between gap-x-6">
          <span>{DATE_FORMAT.format(new Date())}</span>
          <div className="flex flex-wrap items-center gap-x-6">
            <Suspense fallback={null}>
              <PreferencesMenu {...preferencesProps} variant="strip" />
            </Suspense>
            <EditionSwitch className="ss-label inline-flex min-h-[44px] items-center font-semibold underline underline-offset-2" />
          </div>
        </div>
      </div>

      {/* Desktop main row and sub navigation row. */}
      <Masthead
        sections={navSections}
        brand={<HeaderBrand />}
        controls={
          <div className="flex flex-wrap items-center gap-x-6">
            <SiteSearch />
            {/* Ask BEAM: DESKTOP ONLY. `isHandheld` is a user-agent guess and
                decides whether the settings row is read at all; the masthead
                row is lg and up, which decides what is painted. */}
            {beamStarters !== null && <BeamLauncherLazy starters={beamStarters} />}
            <Suspense fallback={null}>
              <BookmarksLauncherSlot />
            </Suspense>
            <DonateLauncher cardEnabled={stripeConfigured()} />
            {isAuthenticated ? (
              <>
                {isAdmin && (
                  <Link href="/admin" className={TEXT_CONTROL}>
                    Admin
                  </Link>
                )}
                <Link
                  href="/my-beacon"
                  aria-label="Go to your My Beacon dashboard"
                  className={TEXT_CONTROL}
                >
                  My Beacon
                </Link>
                <form action="/auth/signout" method="post">
                  <button type="submit" className={TEXT_CONTROL}>
                    Sign out
                  </button>
                </form>
              </>
            ) : (
              <Link href="/login" className={TEXT_CONTROL}>
                Sign in
              </Link>
            )}
          </div>
        }
      />

      {/* Phone header: the compact band, then the format and values line. The
          navigation itself is the bottom tab bar and the drawer it opens. */}
      <div className="band lg:hidden">
        <div className="ss-chrome flex items-center justify-between pt-1">
          <HeaderBrand compact />
          <SiteSearch />
        </div>
        <div className="ss-chrome pb-2">
          <Suspense fallback={null}>
            <PreferencesMenu {...preferencesProps} variant="phone" />
          </Suspense>
        </div>
      </div>

      <Suspense fallback={null}>
        <AppMobileNav
          sections={navSections}
          viewer={{ isAuthenticated, isAdmin }}
          formats={fallbackFormats}
          initialFormatSlug={initialFormatSlug}
          sources={sources}
          initialSourceSlug={initialSourceSlug}
          allFormats={allFormats}
          supportedFormatSlugs={supportedFormatSlugs}
          extras={
            <>
              <DonateLauncher cardEnabled={stripeConfigured()} />
              <Suspense fallback={null}>
                <BookmarksLauncherSlot />
              </Suspense>
            </>
          }
        />
      </Suspense>
    </>
  );
}

/**
 * The Suspense fallback for SiteHeaderControls (PERF-T021): the same blocks,
 * empty, so the logo paints at once and the rows hold roughly their final
 * height. Plain aria-hidden boxes, never tab stops. `likelySignedIn` is a
 * cookie HINT and is not needed for the shape any more: the account area is
 * text now, and the brief wait is invisible at that size. It stays in the
 * signature because site-header.tsx passes it.
 */
export function HeaderControlsFallback({
  likelySignedIn: _likelySignedIn,
}: {
  likelySignedIn: boolean;
}) {
  void _likelySignedIn;
  return (
    <>
      <div
        aria-hidden="true"
        className="band hidden min-h-[44px] lg:block"
      />
      <div className="hidden border-b-3 border-line-strong lg:block">
        <div className="ss-chrome flex items-center py-4">
          <HeaderBrand />
        </div>
      </div>
      <div className="band lg:hidden">
        <div className="ss-chrome flex min-h-[48px] items-center pt-1">
          <HeaderBrand compact />
        </div>
      </div>
    </>
  );
}
