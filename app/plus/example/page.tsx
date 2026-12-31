import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { ExampleGamePlan } from "@/components/membership/example-game-plan";
import { pageShareMetadata } from "@/lib/page-og";
import { lastGoodMembershipSettings, loadMembershipSettingsStrict } from "@/lib/membership/settings";
import { createAdminClient } from "@/lib/supabase/server";

const TITLE = "An example Game Plan";
const DESCRIPTION =
  "A made-up team in a made-up league, showing what a Beacon Plus Game Plan says: priorities, buy and sell calls, trades and grades.";

// The sales switch decides the robots rule, so the page is rebuilt each hour.
export const revalidate = 3600;

/**
 * Search engines see this page only while memberships are on sale, the same rule
 * the sitemap follows. A failed read keeps the last answer this server had, or
 * leaves the page indexable: an outage must not take it out of search.
 */
export async function generateMetadata(): Promise<Metadata> {
  let onSale: boolean;
  try {
    onSale = (await loadMembershipSettingsStrict(createAdminClient())).sales.enabled;
  } catch (err) {
    console.error("[membership] example page settings read failed", err instanceof Error ? err.message : err);
    onSale = lastGoodMembershipSettings()?.sales.enabled ?? true;
  }
  return {
    alternates: { canonical: "/plus/example" },
    title: TITLE,
    description: DESCRIPTION,
    ...(onSale ? {} : { robots: { index: false, follow: true } }),
    ...pageShareMetadata({ key: "plus", title: TITLE, description: DESCRIPTION, path: "/plus/example" }),
  };
}

/** /plus/example, for a reader with no league to try it on. */
export default function PlusExamplePage() {
  return (
    <main id="main">
      <PageBody>
        <PageMasthead eyebrow="Beacon Plus" title={TITLE} />
        <ExampleGamePlan standalone />
        <p className="mt-6">
          <Link href={"/plus" as Route} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
            About Beacon Plus
          </Link>
        </p>
      </PageBody>
    </main>
  );
}
