/**
 * What a signed-out visitor sees at /mock-draft/[code]/results. It reads nothing
 * about the room, so it looks the same whether or not the code is real.
 */

import type { Route } from "next";
import Link from "next/link";
import { PageBody } from "@/components/app-shell/page-body";
import { safeRedirectPath } from "@/lib/safe-redirect";

export function SignedOutResults({ code }: { code: string }) {
  const next = safeRedirectPath(`/mock-draft/${code}/results`);
  const href = `/login?next=${encodeURIComponent(next)}` as Route;
  return (
    <PageBody>
      <section aria-labelledby="mock-results-title" className="band max-w-3xl p-6 sm:p-14">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/ff-beacon-mark-96.png" alt="" width={56} height={56} className="h-14 w-14" />
        <p className="ss-kicker mt-6">Mock draft results</p>
        <h1 id="mock-results-title" className="ss-display mt-2 text-[clamp(36px,5vw,60px)] text-ink">
          Sign in to see these results
        </h1>
        <p className="mt-4 text-[17px] text-ink-muted">
          You need an FF Beacon account to see mock draft results. Sign in or create a free account.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Link href={href} prefetch={false} className="ss-btn ss-btn-lamp w-full sm:w-auto">
            Sign in
          </Link>
          <Link href={href} prefetch={false} className="ss-btn ss-btn-outline w-full sm:w-auto">
            Create a free account
          </Link>
        </div>
        <p className="mt-4 text-sm text-ink-muted">You will come back to this page after you sign in.</p>
      </section>
    </PageBody>
  );
}
