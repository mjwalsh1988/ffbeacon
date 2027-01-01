/**
 * Owns the sign-in link on the signed-out mock draft invitation (mock draft
 * plan section 14, design spec section 15) and that page's metadata. Pure.
 *
 * A code goes into the link only when it has the shape of a room's share code,
 * the same rule as the mock_draft_rooms.share_code check. Anything else gives
 * the plain login page, so no caller-supplied text reaches `next`. Nothing
 * here asks whether a room with that code exists.
 */

import type { Metadata } from "next";
import { safeRedirectPath } from "@/lib/safe-redirect";

const SHARE_CODE_RE = /^[0-9a-z]{10}$/;

export const INVITE_METADATA: Metadata = {
  title: "Mock draft invitation",
  robots: { index: false },
};

/** `/login?next=/mock-draft/{code}`, or `/login` for a code of the wrong shape. */
export function inviteSignInHref(code: unknown): string {
  if (typeof code !== "string" || !SHARE_CODE_RE.test(code)) return "/login";
  const next = safeRedirectPath(`/mock-draft/${code}`);
  return `/login?next=${encodeURIComponent(next)}`;
}
