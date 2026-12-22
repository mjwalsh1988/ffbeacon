import "./characterization-dom";
import { vi } from "vitest";
import { describeOpenBuilder } from "./open-builder-characterization";
import { SignalCheckBuilder } from "./signal-check-builder";

vi.mock("./actions", () => ({ runSignalCheck: vi.fn() }));
vi.mock("@/lib/analytics", () => ({
  trackEvent: vi.fn(),
  currentSection: () => "trade-calculator",
}));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn() };
  return { useRouter: () => router };
});
vi.mock("@/components/commerce/offer-view", () => ({ OfferView: () => null }));

describeOpenBuilder("SignalCheckBuilder", SignalCheckBuilder);
