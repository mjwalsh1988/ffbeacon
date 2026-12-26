/**
 * The home page's Game Plan slot: the Beacon Plus offer, the free strip, or
 * nothing. loadHomeStrip (lib/membership/ad-state.ts) decides which one is true.
 */

import type { ReactNode } from "react";
import { BlueprintFeatureStrip } from "@/components/blueprint-feature-strip";
import type { HomeAd } from "@/lib/membership/ad-state";
import { PlusHomeOffer } from "./plus-home-offer";

export function HomeGamePlanStrip({ strip, eyebrow }: { strip: HomeAd | "free" | null; eyebrow: ReactNode }) {
  if (strip === null) return null;
  if (strip === "free") return <BlueprintFeatureStrip eyebrow={eyebrow} />;
  return <PlusHomeOffer {...strip} />;
}
