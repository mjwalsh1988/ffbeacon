import type { ReactNode } from "react";
import { BriefDeskSubNav } from "@/components/admin/brief-desk-subnav";

/** Consistent header + sub-nav wrapper for every Beacon Desk admin page,
 *  the curation pages under /admin/beacon-brief included.
 *  Each page owns a single H1 for screen-reader navigation. */
export function BriefDeskPageShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <div className="ss-rule-page pt-4">
        <p className="ss-kicker">
          Beacon Desk
        </p>
        <h1 className="ss-display mt-2 text-[clamp(40px,5vw,64px)]">
          {title}
        </h1>
        <p className="mt-3 max-w-3xl text-ink-muted">{description}</p>
      </div>
      <BriefDeskSubNav />
      <div>{children}</div>
    </div>
  );
}
