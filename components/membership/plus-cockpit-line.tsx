/**
 * The one Beacon Plus paragraph on the signed-in home
 * (docs/beacon-plus-design.md 4.3): non-members with a saved league only.
 */

import Link from "next/link";
import type { Route } from "next";
import type { MemberLeagues } from "@/lib/cockpit/member-leagues";
import { formatMoney } from "@/lib/commerce/constants";
import {
  loadAdReader,
  loadAdWindow,
  loadBoardBenefit,
  loadBoardCost,
  loadMonthlyCents,
} from "@/lib/membership/ad-state";
import { boardBenefitSentence } from "@/lib/membership/copy";

export async function PlusCockpitLine({ data }: { data: Promise<MemberLeagues | null> }) {
  const adWindow = await loadAdWindow();
  if (!adWindow) return null;
  const leagues = await data.catch(() => null);
  if (!leagues || leagues.leagues.length === 0) return null;
  if ((await loadAdReader()) !== "sell") return null;
  const link = "inline-flex min-h-11 items-center font-semibold underline";
  if (adWindow.state === "before") {
    const boardCost = await loadBoardCost().catch(() => null);
    return (
      <p className="mt-12 border-t border-line pt-6">
        Game Plan is free until {adWindow.startDate}, then it is part of Beacon Plus.{" "}
        {boardCost ? `${boardCost} ` : ""}
        <Link href={"/plus" as Route} className={link}>
          About Beacon Plus
        </Link>
      </p>
    );
  }
  const monthlyCents = await loadMonthlyCents();
  if (monthlyCents === null) return null;
  const boardLimit = await loadBoardBenefit();
  return (
    <p className="mt-12 border-t border-line pt-6">
      Beacon Plus opens the Game Plan for every league here, from {formatMoney(monthlyCents)} a month.{" "}
      {boardLimit === null ? "" : `${boardBenefitSentence(boardLimit)} `}
      <Link href={"/plus" as Route} className={link}>
        See Beacon Plus
      </Link>
    </p>
  );
}
