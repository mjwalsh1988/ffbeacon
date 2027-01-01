"use client";

import { MemberName } from "@/components/member-name";
import type { MemberBadge } from "@/lib/permissions/badge-styles";
import { useCardHost } from "./card-host";

/** A member's name that opens their card (design spec section 1 and 10.2). */

// The underline goes on the name alone: MemberName's inline boxes do not
// inherit the button's, and the badge is not part of the link look.
const UNDERLINE =
  "[&>span:first-child]:underline [&>span:first-child]:decoration-1 [&>span:first-child]:underline-offset-4 group-hover:[&>span:first-child]:no-underline";

export function MemberNameButton({
  memberKey,
  name,
  badge,
  className,
  truncate,
}: {
  /** The seat number as text, or a watcher's member key. Null for a computer team. */
  memberKey: string | null;
  name: string;
  badge: MemberBadge | null;
  className?: string;
  truncate?: boolean;
}) {
  const host = useCardHost();
  if (!host || memberKey === null) {
    return <MemberName name={name} badge={badge} className={className} truncate={truncate} />;
  }
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      className={`group inline-flex min-h-11 min-w-11 max-w-full items-center text-left${className ? ` ${className}` : ""}`}
      onClick={() => host.openMember(memberKey)}
    >
      <MemberName name={name} badge={badge} className={UNDERLINE} truncate={truncate} />
    </button>
  );
}
