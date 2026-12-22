import "@/app/tools/trade-calculator/characterization-dom";
import { vi } from "vitest";
import { describeOpenBuilder } from "@/app/tools/trade-calculator/open-builder-characterization";
import { OpenTradeBuilder } from "./open-trade-builder";

vi.mock("@/app/tools/trade-calculator/actions", () => ({ runSignalCheck: vi.fn() }));
vi.mock("@/lib/analytics", () => ({
  trackEvent: vi.fn(),
  currentSection: () => "trade-calculator",
}));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn() };
  return { useRouter: () => router };
});
vi.mock("@/components/commerce/offer-view", () => ({ OfferView: () => null }));

describeOpenBuilder("the shared builder, open mode", OpenTradeBuilder);
