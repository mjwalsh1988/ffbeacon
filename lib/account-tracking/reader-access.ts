import "server-only";
import { cache, createElement, type ReactElement } from "react";
import { after, NextResponse } from "next/server";
import { SuspendedNotice } from "@/components/suspended-notice";
import { isAccountSuspended } from "@/lib/account-tracking/suspension";
import { leagueReaderId } from "@/lib/league-reader";

/**
 * Who is asking, and whether an admin has suspended their account
 * (lib/account-tracking/suspension.ts). The one helper for server actions,
 * route handlers and pages.
 *
 * A suspended account is blocked from anything that saves, posts, orders,
 * syncs or uses the account. Public reading pages stay open, and so do the
 * orders already paid for and their files.
 */

export const SUSPENDED_MESSAGE =
  "This account is suspended, so that is not available. Contact support if you think this is a mistake.";

export type ReaderAccess =
  | { state: "guest" }
  | { state: "suspended"; userId: string }
  | { state: "active"; userId: string };

/** Once per request. No round trip: a local signature check and a set held in memory. */
export const readerAccess = cache(async (): Promise<ReaderAccess> => {
  const userId = await leagueReaderId();
  if (!userId) return { state: "guest" };
  const suspended = await isAccountSuspended(userId, (task) => after(task));
  return { state: suspended ? "suspended" : "active", userId };
});

/** For a server action: the message to return, or null to carry on. */
export async function suspendedRefusal(): Promise<string | null> {
  return (await readerAccess()).state === "suspended" ? SUSPENDED_MESSAGE : null;
}

/** For a route handler: the 403 to return, or null to carry on. */
export async function suspendedJson(): Promise<NextResponse | null> {
  if ((await readerAccess()).state !== "suspended") return null;
  return NextResponse.json(
    { error: SUSPENDED_MESSAGE, code: "suspended" },
    { status: 403, headers: { "Cache-Control": "private, no-store" } },
  );
}

/** For a page: the notice to render in its place, or null to carry on. */
export async function suspendedPage(): Promise<ReactElement | null> {
  return (await readerAccess()).state === "suspended" ? createElement(SuspendedNotice) : null;
}
