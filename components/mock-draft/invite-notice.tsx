/**
 * What a signed-out visitor sees at /mock-draft/[code] (design spec section
 * 15). It reads nothing about the room, so it looks the same whether or not the
 * code is real.
 */

import type { Route } from "next";
import Link from "next/link";
import { PageBody } from "@/components/app-shell/page-body";
import { inviteSignInHref } from "@/lib/mock-draft/invite-links";

export function InviteNotice({
  code,
  signedOutLine,
}: {
  code: string;
  /** For someone who was in the room and lost their sign-in. */
  signedOutLine?: string;
}) {
  const href = inviteSignInHref(code) as Route;
  return (
    <PageBody>
      <section aria-labelledby="mock-invite-title" className="band max-w-3xl p-6 sm:p-14">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/ff-beacon-mark-96.png" alt="" width={56} height={56} className="h-14 w-14" />
        <p className="ss-kicker mt-6">Mock draft invitation</p>
        <h1 id="mock-invite-title" className="ss-display mt-2 text-[clamp(36px,5vw,60px)] text-ink">
          You are invited to a mock draft
        </h1>
        {signedOutLine && <p className="mt-4 text-[17px] font-bold text-ink">{signedOutLine}</p>}
        <p className="mt-4 text-[17px] text-ink-muted">
          You have been invited to a mock draft on FF Beacon. Sign in or create a free account to
          join.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Link href={href} prefetch={false} className="ss-btn ss-btn-lamp w-full sm:w-auto">
            Sign in
          </Link>
          <Link href={href} prefetch={false} className="ss-btn ss-btn-outline w-full sm:w-auto">
            Create a free account
          </Link>
        </div>
        {/* A code of the wrong shape gets plain /login, which does not return. */}
        {href !== "/login" && (
          <p className="mt-4 text-sm text-ink-muted">You will come back to this page after you sign in.</p>
        )}
      </section>
    </PageBody>
  );
}
