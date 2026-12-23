import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DeclineRailSections } from "@/components/app-shell/rail-sections";

/**
 * The site-wide 404 page.
 *
 * Next renders this, inside the root layout, for any URL no route matches and
 * for any notFound() that does not have a closer not-found.tsx above it. The
 * status is a real 404 only when nothing has been flushed to the browser before
 * notFound() runs, which is why no loading.tsx may sit above a route whose
 * existence is decided in its page (see app/leagues/loading.tsx for the long
 * version). This file only decides what the reader sees.
 *
 * Next adds a noindex robots tag to a not-found response on its own.
 */

export const metadata: Metadata = {
  title: "Page not found",
};

const LINKS: { href: string; label: string; body: string }[] = [
  {
    href: "/rankings",
    label: "Rankings",
    body: "Player rankings and values for every format we cover.",
  },
  {
    href: "/tools",
    label: "Tools",
    body: "League Pulse, the trade calculator, start/sit, FAAB bids and the rest.",
  },
  {
    href: "/brief",
    label: "The Beacon Brief",
    body: "The latest news, and what it means for your roster.",
  },
  {
    href: "/guides",
    label: "Guides",
    body: "How to play dynasty, superflex, IDP, chopped leagues and more.",
  },
];

export default function NotFound() {
  return (
    <main id="main">
      {/* A missing page under /brief or /players brings no sub menu links, so
          the sub menu holds no empty place beside this page. */}
      <DeclineRailSections />
      <div className="ss-page ss-page-y">
        <div>
          <p className="ss-kicker">Error 404</p>
          <h1 className="ss-display mt-2 text-[clamp(44px,6vw,84px)] text-ink">
            We could not find that page
          </h1>
        </div>
        <p className="mt-4 max-w-xl text-[17px] leading-normal text-ink-muted">
          The address may be mistyped, or the page may have moved or been removed. To look for
          a player or a page by name, use the Search button in the header at the top of the
          page.
        </p>

        <Link href="/" className="ss-btn ss-btn-violet mt-6">
          Go to the home page
          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
        </Link>

        <nav aria-labelledby="not-found-links" className="mt-12">
          <h2
            id="not-found-links"
            className="ss-display text-[28px] text-ink sm:text-[32px]"
          >
            Or try one of these
          </h2>
          <ul role="list" className="mt-6">
            {LINKS.map((link) => (
              <li key={link.href} className="border-b border-line-soft last:border-b-0">
                <Link
                  href={link.href}
                  className="ss-row-edge flex min-h-11 flex-col py-4 hover:bg-wash"
                >
                  <span className="text-base font-bold text-ink">{link.label}</span>
                  <span className="mt-1 text-base leading-normal text-ink-muted">{link.body}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </main>
  );
}
