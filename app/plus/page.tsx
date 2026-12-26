import type { Metadata } from "next";
import { loadPlusPage } from "@/components/membership/plus-page-data";
import { PlusPageView } from "@/components/membership/plus-page-view";
import { loadBoardBenefit, loadMonthlyCents } from "@/lib/membership/ad-state";
import { boardBenefitSentence } from "@/lib/membership/copy";
import { formatMoney } from "@/lib/commerce/constants";
import { pageShareMetadata } from "@/lib/page-og";

const TITLE = "Beacon Plus: a Game Plan for every team you run";

export async function generateMetadata(): Promise<Metadata> {
  const [monthly, boardLimit] = await Promise.all([loadMonthlyCents(), loadBoardBenefit()]);
  const description = `Beacon Plus is the FF Beacon membership. It opens the Game Plan for your Sleeper teams: grades, buy and sell calls, and trades to offer.${
    boardLimit === null ? "" : ` ${boardBenefitSentence(boardLimit)}`
  }${
    monthly === null ? "" : ` From ${formatMoney(monthly)} a month.`
  }`;
  return {
    alternates: { canonical: "/plus" },
    title: TITLE,
    description,
    ...pageShareMetadata({ key: "plus", title: TITLE, description, path: "/plus" }),
  };
}

/** /plus, the Beacon Plus sales page. */
export default async function PlusPage() {
  return <PlusPageView model={await loadPlusPage()} />;
}
