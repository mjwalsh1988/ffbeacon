import { Suspense } from "react";
import { cookies } from "next/headers";
import { HeaderShell } from "@/components/header-shell";
import {
  SiteHeaderControls,
  HeaderControlsFallback,
} from "@/components/site-header-controls";
import {
  isAuthTokenCookieName,
  supabaseAuthCookiePrefix,
} from "@/lib/supabase/auth-cookie";

/**
 * A HINT for layout only: does this request carry a cookie shaped like this
 * project's Supabase auth token. Nothing more. The cookie's shape, and why
 * the prefix is derived from this project's URL, is explained in
 * lib/supabase/auth-cookie.ts, which the Discord invite pill shares.
 *
 * `await cookies()` is a request-scoped read with no network round trip, so
 * this costs nothing like the ~70ms auth call this whole Suspense split
 * (PERF-T021) exists to defer. It can still be wrong in both directions (a
 * stale or forged cookie), so it must never be used for anything except
 * deciding which placeholder the loading fallback reserves. The real,
 * server-verified signed-in state still comes from getNavViewer() inside the
 * Suspense boundary, unchanged.
 */
async function likelySignedIn(): Promise<boolean> {
  const prefix = supabaseAuthCookiePrefix();
  if (!prefix) return false;
  const cookieStore = await cookies();
  return cookieStore
    .getAll()
    .some((c) => isAuthTokenCookieName(c.name, prefix));
}

/**
 * The masthead's synchronous frame (PERF-T021). Everything that needs a
 * database or auth read (the strip, the section links, search, Ask BEAM,
 * donate, the account controls, the phone header and the navigation drawer)
 * lives in components/site-header-controls.tsx inside the Suspense boundary
 * below, and the fallback paints the logo straight away. Before this split the
 * slowest of those reads, the per-reader auth round trip, sat in front of every
 * page's own data.
 *
 * This component is `async` only to read the cookie hint above, which is not a
 * network call. This split does not make any route static: the controls read
 * cookies() and this project has no `experimental.ppr`.
 */
export async function SiteHeader() {
  const authedHint = await likelySignedIn();
  return (
    <HeaderShell>
      <Suspense fallback={<HeaderControlsFallback likelySignedIn={authedHint} />}>
        <SiteHeaderControls />
      </Suspense>
    </HeaderShell>
  );
}
