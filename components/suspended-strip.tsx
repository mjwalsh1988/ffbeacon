import Link from "next/link";
import { readerAccess } from "@/lib/account-tracking/reader-access";

/**
 * One line under the header on every page for a suspended account, so a page
 * that reads as it does for a guest is explained. Not an alert: it is on every
 * page.
 *
 * readerAccess is a local signature check and a set in memory, never an auth
 * round trip or a preferences read. The layout still gives it its own
 * Suspense boundary, because a stale set is read again before it answers.
 */
export async function SuspendedStrip() {
  if ((await readerAccess()).state !== "suspended") return null;
  return (
    <section aria-label="Account notice" className="border-b border-line">
      <p className="ss-page flex min-h-11 flex-wrap items-center gap-x-1 text-sm text-ink">
        This account is suspended.
        <Link
          href="/contact"
          prefetch={false}
          className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Contact support
        </Link>
      </p>
    </section>
  );
}
