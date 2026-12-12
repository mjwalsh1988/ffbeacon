import Link from "next/link";

/**
 * The outer chrome of the site header: the masthead. It is not sticky. It
 * scrolls away with the page, so nothing on the site is positioned against a
 * header height any more (a sticky row uses top-0, or the bookmark bar's height
 * where that bar is docked).
 *
 * The server component renders the strip, the main row, the sub navigation row
 * and the compact phone header and passes them in as `children`.
 */
export function HeaderShell({ children }: { children: React.ReactNode }) {
  return <header className="relative z-40">{children}</header>;
}

/**
 * The logo link: the mark plus "FF Beacon" in the display face. The visible
 * wordmark is hidden from assistive tech because the link's own name,
 * "FF Beacon home", already says it. `compact` is the phone size (28 px mark,
 * 26 px wordmark); the default is the desktop size (40 px mark, 36 px wordmark).
 */
export function HeaderBrand({ compact = false }: { compact?: boolean }) {
  const size = compact ? 28 : 40;
  return (
    <Link
      href="/"
      aria-label="FF Beacon home"
      className="inline-flex min-h-[44px] shrink-0 items-center gap-2.5 no-underline"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/img/ff-beacon-mark-96.png"
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="shrink-0"
      />
      <span
        aria-hidden="true"
        className={`ss-display ${compact ? "text-[26px]" : "text-[36px]"}`}
      >
        FF Beacon
      </span>
    </Link>
  );
}
