import Link from "next/link";
import { FOOTER_COLUMNS, SOCIAL_LINKS, SITE, type FooterLink } from "@/lib/site";
import { footerGuideLinks } from "@/lib/guides/published";
import { AnalyticsControl } from "@/components/analytics-control/analytics-control";
import { BeaconMark } from "@/components/beacon-mark";
import { readAnalyticsState } from "@/lib/analytics-consent-server";
import { applyOrder } from "@/lib/site-layout/order";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { listedTools } from "@/lib/listed-tools";
import { isMockDraftListed } from "@/lib/mock-draft/listed";

/**
 * The footer, with its Tools column in the main menu's tool order (edited at
 * /admin/site-layout). The root layout renders this inside a Suspense boundary
 * with SiteFooterFallback as the fallback. loadSiteLayout never throws, so the
 * real footer always follows.
 */
export async function SiteFooterWithLayout() {
  const [layout, analytics, mockDraft] = await Promise.all([
    loadSiteLayout(),
    readAnalyticsState(),
    isMockDraftListed(),
  ]);
  return (
    <SiteFooter toolOrder={layout.menu.toolOrder} analyticsOn={analytics.on} mockDraft={mockDraft} />
  );
}

/**
 * What holds the footer's place while the layout is read: the same top margin,
 * border and ground, and nothing in it, the way AppRailFallback holds the
 * rail's. Not a second full footer, which would be serialized into every page's
 * payload beside the real one and could paint the Tools column in the wrong
 * order for a moment.
 */
export function SiteFooterFallback() {
  return <div aria-hidden="true" className="mt-24 min-h-[20rem] border-t border-line" />;
}

/**
 * A column's links, with the published guides spliced in where the column asks
 * for them (the Learn column). The guide links come from the guides register,
 * so publishing a guide is enough to put it here and nothing in lib/site.ts
 * has to change.
 */
function columnLinks(
  column: (typeof FOOTER_COLUMNS)[number],
  toolOrder: readonly string[] | undefined,
  mockDraft: boolean,
): FooterLink[] {
  const links = listedTools(column.links, mockDraft);
  const base =
    column.followsMenuToolOrder && toolOrder
      ? applyOrder(links, toolOrder, (link) => link.href)
      : links;
  if (column.guidesAt === undefined) return base;
  return [
    ...base.slice(0, column.guidesAt),
    ...footerGuideLinks(),
    ...base.slice(column.guidesAt),
  ];
}

export function SiteFooter({
  toolOrder,
  analyticsOn = false,
  mockDraft = false,
}: {
  toolOrder?: readonly string[];
  /** What the analytics switch shows until the browser answers for itself. */
  analyticsOn?: boolean;
  /** Whether the mock draft switch is on. */
  mockDraft?: boolean;
} = {}) {
  const year = new Date().getFullYear();
  return (
    <footer className="mt-24 border-t border-line">
      <div className="ss-chrome py-16">
        {/* Top grid: About column (wider) on the left, the navigational
            columns on the right. Mobile stacks them linearly, sm pairs
            them 2-up, md fits three across, lg lays out the full row. */}
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-[1.6fr_1fr_1fr_1fr_1fr]">
          <AboutColumn />
          {FOOTER_COLUMNS.map((column) => (
            <nav
              key={column.heading}
              aria-labelledby={`footer-${column.heading.toLowerCase()}`}
            >
              <h2
                id={`footer-${column.heading.toLowerCase()}`}
                className="ss-label mb-3 font-semibold text-accent"
              >
                {column.heading}
              </h2>
              {/* Each link is a 44px target at every width. */}
              <ul className="text-sm">
                {columnLinks(column, toolOrder, mockDraft).map((link) => (
                  <li key={`${column.heading}-${link.label}`}>
                    {link.disabled ? (
                      <span
                        className="cursor-default text-ink-subtle"
                        aria-disabled="true"
                      >
                        {link.label}
                      </span>
                    ) : (
                      <Link
                        href={link.href}
                        className="inline-flex min-h-11 min-w-11 items-center text-ink-muted hover:text-ink"
                      >
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <AnalyticsControl initialOn={analyticsOn} />

        <div className="ss-label mt-12 text-ink-muted">
          <p>
            © {year} {SITE.name}
          </p>
        </div>
      </div>
    </footer>
  );
}

function AboutColumn() {
  return (
    <div className="max-w-sm">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center text-base"
        aria-label={`${SITE.name} home`}
      >
        <BeaconMark logoSize={32} />
      </Link>
      <p className="mt-4 text-sm leading-relaxed text-ink-muted">{SITE.about}</p>
      <ul className="mt-5 flex items-center gap-2" aria-label="Social profiles">
        {SOCIAL_LINKS.map((link) => (
          <li key={link.label}>
            {link.disabled ? (
              <span
                aria-disabled="true"
                aria-label={`${SITE.name} on ${link.label} (no link)`}
                className="inline-flex h-11 w-11 cursor-default items-center justify-center border border-dashed border-line text-ink-subtle"
              >
                <SocialIcon name={link.label} className="h-4 w-4" />
              </span>
            ) : (
              <a
                href={link.href}
                {...(link.external
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
                aria-label={`${SITE.name} on ${link.label}${link.external ? " (opens in new tab)" : ""}`}
                className="inline-flex h-11 w-11 items-center justify-center border border-line text-ink hover:bg-wash"
              >
                <SocialIcon name={link.label} className="h-4 w-4" />
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SocialIcon({
  name,
  className,
}: {
  name: "Instagram" | "X" | "TikTok" | "YouTube" | "Discord";
  className?: string;
}) {
  const shared = {
    className,
    viewBox: "0 0 24 24",
    "aria-hidden": true as const,
    focusable: false,
  };
  switch (name) {
    case "Instagram":
      return (
        <svg
          {...shared}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <path d="M16 11.37a4 4 0 1 1-7.91 1.16 4 4 0 0 1 7.91-1.16Z" />
          <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
        </svg>
      );
    case "X":
      return (
        <svg {...shared} fill="currentColor">
          <path d="M18.244 2H21.5l-7.5 8.572L23 22h-6.86l-5.36-6.97L4.7 22H1.44l8.02-9.16L1 2h6.99l4.84 6.42L18.244 2Zm-1.2 18h1.86L7.05 4H5.07l11.974 16Z" />
        </svg>
      );
    case "TikTok":
      return (
        <svg {...shared} fill="currentColor">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5.8 20.1a6.34 6.34 0 0 0 10.86-4.43V8.84a8.16 8.16 0 0 0 4.77 1.52V6.92a4.85 4.85 0 0 1-1.84-.23Z" />
        </svg>
      );
    case "YouTube":
      return (
        <svg {...shared} fill="currentColor">
          <path d="M23.5 6.2a3.02 3.02 0 0 0-2.12-2.14C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.51A3.02 3.02 0 0 0 .5 6.2 31.6 31.6 0 0 0 0 12a31.6 31.6 0 0 0 .5 5.8 3.02 3.02 0 0 0 2.12 2.14c1.88.51 9.38.51 9.38.51s7.5 0 9.38-.51a3.02 3.02 0 0 0 2.12-2.14A31.6 31.6 0 0 0 24 12a31.6 31.6 0 0 0-.5-5.8ZM9.6 15.57V8.43L15.82 12 9.6 15.57Z" />
        </svg>
      );
    case "Discord":
      return (
        <svg {...shared} fill="currentColor">
          <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.07.07 0 0 0-.075.035c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.075-.035 19.74 19.74 0 0 0-4.885 1.515.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.2 14.2 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
        </svg>
      );
    default:
      return null;
  }
}
