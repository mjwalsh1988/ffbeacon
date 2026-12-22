import Link from "next/link";

/**
 * What a suspended account gets in place of a page that uses the account
 * (lib/account-tracking/reader-access.ts). It carries the page's h1. The
 * caller supplies the main landmark.
 */
export function SuspendedNotice() {
  const secondary = "ss-btn ss-btn-outline";
  return (
    <div className="flex min-h-[50vh] flex-col justify-center">
      <h1 className="ss-display text-[clamp(40px,5.5vw,72px)] text-ink">
        This account is suspended
      </h1>
      <p className="mt-4 max-w-md text-[17px] leading-relaxed text-ink-muted">
        Your account tools, league pages and saved items are turned off. You can still read
        rankings, player pages, guides and the Beacon Brief. If you think this is a mistake,
        contact support.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link href="/contact" prefetch={false} className="ss-btn ss-btn-violet">
          Contact support
        </Link>
        <Link href="/my-beacon/orders" prefetch={false} className={secondary}>
          Your past orders
        </Link>
        <form action="/auth/signout" method="post">
          <button type="submit" className={secondary}>
            Sign out
          </button>
        </form>
        <Link href="/" prefetch={false} className={secondary}>
          Go to the home page
        </Link>
      </div>
    </div>
  );
}
