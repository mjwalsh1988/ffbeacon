/**
 * One link in a list of places to go: a name and a line saying what you get,
 * as a ruled row (a 1 px rule under it, nothing around it). Used by About and
 * the author page, where most of what a reader wants next is somewhere else on
 * the site.
 *
 * The whole row is the link, so the target is a 44px-plus rectangle rather than
 * a few words of text, and the icon is decorative because the name carries the
 * accessible name.
 *
 * Presentational server component.
 */

import Link from "next/link";
import type { Route } from "next";
import { ArrowRight, type LucideIcon } from "lucide-react";

export function LinkTile({
  href,
  icon: Icon,
  title,
  body,
  accent = "cyan",
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  body: string;
  accent?: "cyan" | "purple";
}) {
  const color = accent === "purple" ? "text-violet-ink" : "text-accent";
  return (
    <Link
      href={href as Route}
      className="ss-row-edge group flex min-h-11 items-start gap-3 border-b border-line-soft py-3.5 hover:bg-wash"
    >
      <span aria-hidden="true" className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center ${color}`}>
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        {/* The sr-only full stop matters: the title and the line under it
            share one link, and without it they run together into a single
            sentence when read as the link's name. */}
        <span className="block text-[17px] font-bold text-ink">
          {title}
          <span className="sr-only">. </span>
        </span>
        <span className="mt-0.5 block text-[15px] leading-normal text-ink-muted">{body}</span>
      </span>
      <ArrowRight
        aria-hidden="true"
        className="mt-1.5 h-4 w-4 shrink-0 text-ink motion-safe:group-hover:translate-x-0.5"
      />
    </Link>
  );
}
