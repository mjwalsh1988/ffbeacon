import type { ReactNode } from "react";

/** One part of the membership analytics page: a heading and how it is counted. */
export function MembershipAnalyticsSection({
  id,
  title,
  definition,
  children,
}: {
  id: string;
  title: string;
  definition: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="ss-section mt-10 pt-6">
      <h2 id={id} className="ss-display text-[28px] sm:text-[32px]">
        {title}
      </h2>
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-ink-muted">{definition}</p>
      {children}
    </section>
  );
}
