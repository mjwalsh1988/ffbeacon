import type { Metadata } from "next";
import { loadPlusPage } from "@/components/membership/plus-page-data";
import { PlusPageView } from "@/components/membership/plus-page-view";
import { loadBoardBenefit, loadMonthlyCents } from "@/lib/membership/ad-state";
import { boardBenefitSentence } from "@/lib/membership/copy";
import { formatMoney } from "@/lib/commerce/constants";
import { pageShareMetadata } from "@/lib/page-og";
import { lastGoodMembershipSettings, loadMembershipSettingsStrict } from "@/lib/membership/settings";
import { createAdminClient } from "@/lib/supabase/server";

const TITLE = "Beacon Plus: a Game Plan for every team you run";

// The sales switch decides the robots rule, so the page is never older than this.
export const revalidate = 3600;

/**
 * Search engines see this page only while memberships are on sale, the same rule
 * the sitemap follows. A failed read keeps the last answer this server had, or
 * leaves the page indexable: an outage must not take it out of search.
 */
async function membershipsOnSale(): Promise<boolean> {
  try {
    return (await loadMembershipSettingsStrict(createAdminClient())).sales.enabled;
  } catch (err) {
    console.error("[membership] /plus settings read failed", err instanceof Error ? err.message : err);
    return lastGoodMembershipSettings()?.sales.enabled ?? true;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const [monthly, boardLimit, onSale] = await Promise.all([
    loadMonthlyCents(),
    loadBoardBenefit(),
    membershipsOnSale(),
  ]);
  const description = `Beacon Plus is the FF Beacon membership. It opens the Game Plan for your Sleeper teams: grades, buy and sell calls, and trades to offer.${
    boardLimit === null ? "" : ` ${boardBenefitSentence(boardLimit)}`
  }${
    monthly === null ? "" : ` From ${formatMoney(monthly)} a month.`
  }`;
  return {
    alternates: { canonical: "/plus" },
    title: TITLE,
    description,
    ...(onSale ? {} : { robots: { index: false, follow: true } }),
    ...pageShareMetadata({ key: "plus", title: TITLE, description, path: "/plus" }),
  };
}

/** /plus, the Beacon Plus sales page. */
export default async function PlusPage() {
  return <PlusPageView model={await loadPlusPage()} />;
}
