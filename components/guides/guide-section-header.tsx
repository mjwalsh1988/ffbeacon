/**
 * The heading that starts every section of a guide, in one place so every
 * guide opens a section the same way.
 *
 * A 3 px rule marks where the section begins, a small accent kicker says what
 * kind of section it is, and the heading follows. The kicker is read: on the
 * course-style guides it carries the lesson number, which is worth hearing.
 * The heading carries the meaning and is what the section's aria-labelledby
 * points at.
 *
 * `tone` is kept so existing callers compile; there is one accent now.
 *
 * Presentational server component.
 */

import type { LucideIcon } from "lucide-react";

export function GuideSectionHeader({
  id,
  eyebrow,
  heading,
  icon: Icon,
}: {
  id: string;
  /** Optional: a section that needs no label above it simply has none. */
  eyebrow?: string;
  heading: string;
  tone?: "cyan" | "purple";
  /** Decorative. Sits beside the eyebrow; the heading carries the meaning. */
  icon?: LucideIcon;
}) {
  return (
    <>
      <div aria-hidden="true" className="w-full border-t-[3px] border-line" />
      {eyebrow && (
        <p className="ss-kicker mt-4 flex items-center gap-1.5 text-accent">
          {Icon && <Icon aria-hidden="true" className="h-3.5 w-3.5" />}
          {eyebrow}
        </p>
      )}
      <h2
        id={id}
        className={`scroll-mt-6 text-[32px] font-bold leading-[1.1] tracking-tight text-ink sm:text-[36px] ${
          eyebrow ? "mt-1.5" : "mt-4"
        }`}
      >
        {heading}
      </h2>
    </>
  );
}

/** The heading one level down, so a guide's h3s agree with each other too. */
export function GuideSubheading({
  id,
  children,
  className = "",
}: {
  id?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h3
      id={id}
      className={`scroll-mt-6 text-[22px] font-bold tracking-tight text-ink sm:text-2xl ${className}`}
    >
      {children}
    </h3>
  );
}
