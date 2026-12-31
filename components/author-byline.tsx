/**
 * The visible byline for a page whose structured data names the author
 * (authorJsonLd in lib/json-ld.ts), so the two say the same thing.
 */

import Link from "next/link";
import { SITE } from "@/lib/site";

export function AuthorByline() {
  return (
    <p className="text-sm text-ink-muted">
      By{" "}
      <Link
        rel="author"
        href={SITE.author.bylineHref}
        className="ss-link inline-flex min-h-11 min-w-11 items-center font-semibold"
      >
        {SITE.author.name}
      </Link>
    </p>
  );
}
