/**
 * A member's name and, when their role shows one, its badge (mock draft design
 * spec section 1). No hooks, so server and client components can both use it.
 * The mark is decorative; the label beside it is what a screen reader hears,
 * as "Michael, Admin".
 *
 * Everything here is inline flow on purpose. A flex child or an absolutely
 * positioned sr-only span is block level to a screen reader and can become a
 * stop of its own, so the comma is ordinary inline text at zero size.
 */

import type { BadgeStyle, MemberBadge } from "@/lib/permissions/badge-styles";

const TAG_CLASS: Record<Exclude<BadgeStyle, "mark_full" | "mark_outline">, string> = {
  tag_violet: "ss-tag ss-tag-violet",
  tag_lamp: "ss-tag ss-tag-lamp",
  tag_flare: "ss-tag ss-tag-flare",
  tag_outline: "ss-tag",
};

/** A long label (20 characters at most) wraps inside its tag on a phone. */
const TAG_WRAP = "ml-1.5 max-w-full whitespace-normal break-words align-middle leading-tight";

function Badge({ badge }: { badge: MemberBadge }) {
  if (badge.style !== "mark_full" && badge.style !== "mark_outline") {
    return <span className={`${TAG_CLASS[badge.style]} ${TAG_WRAP}`}>{badge.label}</span>;
  }
  const outline = badge.style === "mark_outline";
  // One inline box, so the mark moves to a new line together with its label.
  return (
    <span className="ml-1.5 inline-block max-w-full break-words align-middle">
      {/* eslint-disable-next-line @next/next/no-img-element -- an 18px static mark that needs no resizing */}
      <img
        src="/img/ff-beacon-mark-96.png"
        alt=""
        width={18}
        height={18}
        className={`mr-1.5 inline-block h-[18px] w-[18px] align-middle${outline ? " grayscale" : ""}`}
      />
      <span className={`ss-label font-semibold ${outline ? "text-ink-subtle" : "text-ink"}`}>
        {badge.label}
      </span>
    </span>
  );
}

export function MemberName({
  name,
  badge,
  className,
  truncate = false,
}: {
  name: string;
  badge: MemberBadge | null;
  className?: string;
  /** Cut a long name off with an ellipsis instead of breaking it over lines. */
  truncate?: boolean;
}) {
  return (
    <span className={`inline-block max-w-full${className ? ` ${className}` : ""}`}>
      <span
        className={`font-bold text-ink ${truncate ? "inline-block max-w-full truncate align-middle" : "break-words"}`}
      >
        {name}
      </span>
      {badge && (
        <>
          <span className="text-[0px]">, </span>
          <Badge badge={badge} />
        </>
      )}
    </span>
  );
}
