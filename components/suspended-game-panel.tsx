import Link from "next/link";
import { SUSPENDED_MESSAGE } from "@/lib/account-tracking/reader-access";

/** In place of a game for a suspended account. The page keeps its own h1. */
export function SuspendedGamePanel() {
  return (
    <div className="max-w-2xl py-12">
      <h2 className="ss-display text-[28px] text-ink sm:text-[32px]">This account is suspended</h2>
      <p className="mt-4 text-base leading-relaxed text-ink-muted">{SUSPENDED_MESSAGE}</p>
      <Link href="/contact" prefetch={false} className="ss-btn ss-btn-outline mt-4">
        Contact support
      </Link>
    </div>
  );
}
