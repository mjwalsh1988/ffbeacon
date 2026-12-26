/**
 * What a buyer with no membership sees today, as labeled lines. Every figure
 * comes from the helpers checkout and the gate use.
 */

import { formatMoney } from "@/lib/commerce/constants";
import { formatEasternLongDate } from "@/lib/datetime";
import type { MembershipSettings } from "@/lib/membership/default-settings";
import { isFeaturePremium, PREMIUM_FEATURES, programStart } from "@/lib/membership/features";
import { seasonAt, seasonPassPrice, seasonWindow, targetSeasonYear } from "@/lib/membership/seasons";

export interface BuyerLine {
  label: string;
  value: string;
}

export interface SeasonProduct {
  priceCents: number;
  onSale: boolean;
}

function windowText(year: number, settings: MembershipSettings): string {
  const { startsAt, endsAt } = seasonWindow(year, settings);
  // The end is exclusive, so the last day is the instant before it.
  const lastDay = new Date(endsAt.getTime() - 1);
  return `${formatEasternLongDate(startsAt.toISOString())} through ${formatEasternLongDate(lastDay.toISOString())}`;
}

function priceText(
  settings: MembershipSettings,
  product: SeasonProduct | null,
  year: number | null,
  now: Date,
): string {
  if (!product) return "No season pass product";
  if (!product.onSale) return "The season pass is off sale";
  const price = year === null ? null : seasonPassPrice(product.priceCents, now, year, settings);
  if (!price) return "No season pass to sell";
  return price.reduced
    ? `${formatMoney(price.priceCents)}, ${formatMoney(price.reductionCents)} off ${formatMoney(product.priceCents)}`
    : `${formatMoney(price.priceCents)}, the full price`;
}

export function buyerView(
  settings: MembershipSettings,
  product: SeasonProduct | null,
  now: Date,
): BuyerLine[] {
  const season = seasonAt(now, settings);
  const target = targetSeasonYear(now, [], settings);
  return [
    {
      label: "Membership sales",
      value: settings.sales.enabled ? "On" : "Off. Only an admin account can check out.",
    },
    {
      label: "Paywall start date",
      value: formatEasternLongDate(programStart(settings).toISOString()),
    },
    ...PREMIUM_FEATURES.map((feature) => ({
      label: `${feature.name} today`,
      value: isFeaturePremium(settings, feature.key, now)
        ? feature.premiumText(settings)
        : feature.openText(settings),
    })),
    {
      label: season.inSeason ? "Season under way" : "Next season",
      value: windowText(season.year, settings),
    },
    {
      label: "A new season pass covers",
      value: target === null ? "No season" : windowText(target, settings),
    },
    { label: "Season pass price today", value: priceText(settings, product, target, now) },
  ];
}
