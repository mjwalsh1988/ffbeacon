import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** The way out of a room that a league page opened. A real link, not a step. */
export function BackToOverviewLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="-ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-medium text-ink-muted underline underline-offset-4 hover:text-ink"
    >
      <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
      Back to league overview
    </Link>
  );
}
