import { readerAccess } from "@/lib/account-tracking/reader-access";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getActiveFormats, getAvailableSources } from "@/lib/source";
import { resolveFormatSlug, resolveSourceSlug } from "@/lib/preferences";
import { loadSavedSleeperHandle } from "@/lib/sleeper-handle/resolve";
import { shortFormatName } from "@/lib/format-display";
import { SITE_TIME_ZONE } from "@/lib/datetime";
import { pageShareMetadata } from "@/lib/page-og";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { PageRailProvider } from "@/components/app-shell/page-rail";
import { BeaconRail, type BeaconRailFacts } from "./beacon-rail";
import { DashboardColumns } from "./dashboard-columns";

const metadata: Metadata = {
  description:
    "My Beacon holds your leagues, rankings, custom boards, and every FF Beacon tool in one accessible place.",
  // Every page under /my-beacon is private, but a link to one still gets
  // pasted into chats; it should say what My Beacon is, not show the homepage.
  ...pageShareMetadata({
    key: "my-beacon",
    title: "My Beacon",
    description:
      "Your saved Sleeper leagues, custom ranking boards, draft trackers and bookmarks, in one place on FF Beacon.",
    path: "/my-beacon",
  }),
};

/**
 * The tab title is the first thing a screen reader speaks, so a suspended
 * reader's must not name a page they are not getting. A template with no %s is
 * a constant: it replaces each child page's own title on the server. The
 * orders pages stay open, so they set an absolute title the template leaves
 * alone. It does not reach app/my-beacon/page.tsx, which shares this segment
 * and says it itself.
 * readerAccess is the same cached call the layout body makes.
 */
export async function generateMetadata(): Promise<Metadata> {
  const suspended = (await readerAccess()).state === "suspended";
  return {
    ...metadata,
    title: suspended
      ? { template: "Account suspended", default: "Account suspended" }
      : { template: "%s | My Beacon", default: "My Beacon" },
  };
}

// Force-dynamic across the entire /my-beacon space because every page
// reads the authenticated user's session on the server.
export const dynamic = "force-dynamic";

export default async function MyBeaconLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/my-beacon");
  }

  // A suspended account: no account data is read here. Each page renders the
  // suspended notice itself, except the orders pages, which stay open.
  if ((await readerAccess()).state === "suspended") {
    return (
      <main id="main">
        <div className="ss-page ss-page-y">{children}</div>
      </main>
    );
  }

  let sleeperUnread = false;
  // Everything the masthead and the rail need, in one pass. The registry reads
  // and the preference resolvers are React.cache'd, so a page that needs the
  // same values shares these Promises rather than running them again.
  const [
    { data: prefs },
    { count: boardCount },
    formats,
    sources,
    formatRes,
    sourceRes,
    savedHandle,
  ] = await Promise.all([
    supabase
      .from("user_preferences")
      .select("first_name, is_admin")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("user_ranking_boards")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id),
    getActiveFormats(supabase),
    getAvailableSources(supabase),
    // No URL params in this space, so the resolvers fall through DB, then
    // cookie, then default. For a signed-in user that is almost always the DB.
    resolveFormatSlug(supabase, undefined),
    resolveSourceSlug(supabase, undefined),
    // The reader's Sleeper identity, through the one module allowed to read it
    // (D1).
    loadSavedSleeperHandle(supabase, { onReadFailed: () => void (sleeperUnread = true) }),
  ]);

  // Greeting name priority: the auth display name, then the saved first name,
  // then the email's local part, then a friendly fallback.
  const metaDisplayName =
    typeof user.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name.trim()
      : "";
  const firstName = prefs?.first_name?.trim() ?? "";
  const emailLocalPart = user.email ? user.email.split("@")[0] : "";
  const displayName =
    metaDisplayName || firstName || emailLocalPart || "fantasy player";

  const formatFull =
    formats.find((f) => f.slug === formatRes.slug)?.display_name ?? "Not set";
  const sourceDisplay =
    sources.find((s) => s.slug === sourceRes.slug)?.display_name ?? "Not set";

  // Short month plus year reads more kindly than a full date, and avoids the
  // "member for N days" pattern.
  const memberSince = user.created_at
    ? new Intl.DateTimeFormat("en-US", {
        month: "short",
        year: "numeric",
        timeZone: SITE_TIME_ZONE,
      }).format(new Date(user.created_at))
    : "Not known";

  const facts: BeaconRailFacts = {
    formatShort: shortFormatName(formatFull),
    formatFull,
    sourceDisplay,
    boardCount: boardCount ?? 0,
    sleeperUsername: savedHandle?.username ?? null,
    sleeperAvatar: savedHandle?.avatar ?? null,
    ...(sleeperUnread ? { sleeperUnread } : {}),
    memberSince,
    isAdmin: Boolean(prefs?.is_admin),
  };

  // The masthead carries this space's H1, so every child page starts at H2.
  return (
    <main id="main">
      <PageBody flush>
        <PageMasthead
          eyebrow="My Beacon"
          headingLevel="h1"
          title={`Welcome back, ${displayName}.`}
          description="One place to run your leagues, your boards, and every tool in the system. Same clarity, by eye or by ear."
        />
      </PageBody>

      {/* The rail is the account summary on most of this space, and the page's
          own on a draft board. See lib/dashboard-rail.ts for how that is
          decided and components/app-shell/page-rail.tsx for how the content
          gets there. */}
      <PageRailProvider>
        <DashboardColumns
          railLabel="My Beacon account summary"
          rail={<BeaconRail facts={facts} />}
        >
          {children}
        </DashboardColumns>
      </PageRailProvider>
    </main>
  );
}
