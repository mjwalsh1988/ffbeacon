"use client";

import { createContext, useContext, useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { noticeNextPath } from "@/components/sleeper-handle/notice-next-path";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { toolReturnPath, type RoomTarget } from "./room-entry";

/** What the room says, once, when the reader's session ends under it. */
export const SIGNED_OUT_MESSAGE =
  "You are signed out. Picks have stopped updating. Sign in to continue.";

/** What the room says, once, when a sync works again after that. */
export const SIGNED_IN_AGAIN_MESSAGE = "Signed in again. Picks are updating.";

/**
 * Whether the room knows the reader is signed out. The room provides it and
 * SyncPanel reads it, because the header between the two has no use for it.
 */
export const SignedOutContext = createContext(false);

/**
 * The open league and view, when the address does not name them, and the handle
 * the league list was looked up by if it was typed or linked. The tool page's
 * room keeps these in state. Null inside a league page, where the current path
 * and query are already the way back.
 */
export const SignedOutTargetContext = createContext<
  (RoomTarget & { username?: string | null }) | null
>(null);

/**
 * The visible half of the signed-out state: the sentence and a way back in.
 *
 * Not a live region, and it takes no focus when it appears. SyncPanel's status
 * line does the announcing. The link opens a new tab because signing in here
 * would throw away a trade that is being built.
 */
export function SignedOutNotice({
  message = null,
  onFocusLost,
}: {
  /** Left out where the page around the link already says why it is there. */
  message?: string | null;
  /**
   * Called when the notice goes away with focus on its link, which is where a
   * reader coming back from the sign-in tab is. Move focus somewhere near.
   */
  onFocusLost?: () => void;
}) {
  const pathname = usePathname();
  const search = useSearchParams();
  const target = useContext(SignedOutTargetContext);
  const returnTo = target
    ? toolReturnPath(target.username ?? search?.get("username"), target)
    : safeRedirectPath(
        noticeNextPath(
          pathname ?? "/tools/on-the-clock",
          Object.fromEntries(search?.entries() ?? []),
        ),
        "/tools/on-the-clock",
      );

  const linkRef = useRef<HTMLAnchorElement | null>(null);
  const onFocusLostRef = useRef(onFocusLost);
  useLayoutEffect(() => {
    onFocusLostRef.current = onFocusLost;
  }, [onFocusLost]);
  // A layout effect's cleanup runs while the link is still in the document, so
  // it can tell whether focus is about to be dropped.
  useLayoutEffect(() => {
    const link = linkRef.current;
    return () => {
      if (link && document.activeElement === link) onFocusLostRef.current?.();
    };
  }, []);

  return (
    <div className="mt-2 border-l-2 border-signal-warning pl-3">
      {message ? (
        <p className="mb-2 text-sm leading-snug text-ink">{message}</p>
      ) : null}
      <Link
        ref={linkRef}
        href={`/login?next=${encodeURIComponent(returnTo)}`}
        target="_blank"
        rel="noopener"
        prefetch={false}
        className="ss-btn ss-btn-outline ss-btn-sm min-h-11 py-2 text-center"
      >
        Sign in (opens in a new tab)
      </Link>
    </div>
  );
}
