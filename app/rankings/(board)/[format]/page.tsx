import type { Metadata } from "next";
import { shareMetadata } from "@/lib/page-og";
import { notFound } from "next/navigation";
import { createCachedReadClient, createClient } from "@/lib/supabase/server";
import { readPosition } from "@/lib/format";
import { getActiveFormats, getActiveFormatsStrict } from "@/lib/source";
import { resolveSourceSlug } from "@/lib/preferences";
import { rankingsSeoCopy, type RankingFormat } from "@/lib/rankings-formats";
import { RankingsView } from "@/components/rankings/rankings-view";

/**
 * Per-format rankings page, e.g. /rankings/dynasty-ppr-sflex.
 *
 * Why these exist as paths. /rankings previously served all twelve formats behind
 * `?format=`, holding one fixed h1 and one title across every combination. Google saw
 * twelve URLs it could only read as near-duplicates, so at best one of them ranked and
 * queries like "dynasty superflex rankings" had nothing aimed at them. Each format now
 * has its own path, h1, title, meta description, and canonical.
 *
 * Source stays a query param and canonicalizes back to this path. A data source is a
 * reader preference, not a search intent: nobody types a source name into Google
 * alongside a format, and indexing format x source would turn twelve real pages into
 * roughly fifty duplicates, which is the problem we are undoing.
 *
 * Position also canonicalizes back here. Position-specific ranking queries are real
 * demand and probably deserve their own pages later, but that is a separate decision
 * with its own copy to write, and shipping it as an indexable facet of this page would
 * just recreate the duplication.
 */

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ format: string }>;
  searchParams: Promise<{
    position?: string;
    source?: string;
    format?: string;
  }>;
};

/**
 * Look the requested slug up among active formats. Unknown or retired slugs 404.
 *
 * Uses the cookie-free read client: format_configs is public data, and this also runs
 * from generateStaticParams at build time where there is no request to read cookies
 * from. Reaching for the cookie-backed client here fails the build outright with
 * "cookies was called outside a request scope".
 */
async function activeFormat(slug: string): Promise<RankingFormat | null> {
  // Strict: null here becomes a 404, which a failed read must never be.
  const formats = await getActiveFormatsStrict(createCachedReadClient());
  const match = formats.find((f) => f.slug === slug);
  if (!match) return null;
  return match as unknown as RankingFormat;
}

/**
 * Declare the twelve format paths.
 *
 * The route is force-dynamic (the board reads cookies for source preference and
 * Discord membership), so this prerenders nothing. It exists so the routes are known
 * at build time and appear in the build manifest.
 */
export async function generateStaticParams() {
  const formats = await getActiveFormats(createCachedReadClient());
  return formats.map((f) => ({ format: f.slug }));
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { format: slug } = await params;
  const format = await activeFormat(slug);
  if (!format) return { title: "Rankings format not found" };

  const copy = rankingsSeoCopy(format);
  return {
    title: copy.title,
    description: copy.description,
    // Canonical drops every query param, so ?source= and ?position= variants
    // consolidate here instead of competing with this page.
    alternates: { canonical: `/rankings/${format.slug}` },
    // Each format has its own card: the format's name and its top five, on
    // the registry's default source for that format.
    ...shareMetadata({
      imagePath: `/api/og/rankings/${format.slug}`,
      title: copy.title,
      description: copy.description,
      path: `/rankings/${format.slug}`,
    }),
  };
}

export default async function FormatRankingsPage({
  params,
  searchParams,
}: PageProps) {
  const [{ format: slug }, query] = await Promise.all([params, searchParams]);

  // No `?format=` handling here. The header's format dropdown pushes
  // `${pathname}?format=<slug>` (see components/format-toggle.tsx), which on this
  // route would put two formats in one URL, and middleware answers that with a
  // permanent 308 to the chosen format's path before this page renders
  // (lib/rankings-format-redirect.ts). A redirect() from here could not do that:
  // app/rankings/(board)/loading.tsx has already flushed a 200 by the time it runs, so it
  // went out as a meta refresh inside a 200 whose canonical still named this page.

  const format = await activeFormat(slug);
  if (!format) notFound();

  const supabase = await createClient();
  const sourceResolution = await resolveSourceSlug(supabase, query.source);
  const copy = rankingsSeoCopy(format);

  return (
    <RankingsView
      formatSlug={format.slug}
      requestedSourceSlug={sourceResolution.slug}
      position={readPosition(query.position)}
      basePath={`/rankings/${format.slug}`}
      hasActiveFilter={Boolean(query.position || query.source)}
      eyebrow="Rankings"
      title={copy.headline}
      intro={copy.intro}
    />
  );
}
