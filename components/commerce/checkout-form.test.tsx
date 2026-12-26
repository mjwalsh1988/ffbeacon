/** A failed in-progress read is said, and never taken for "none". */

import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), unstable_rethrow: vi.fn() }));
vi.mock("@/app/actions/commerce", () => ({ createOrderAction: vi.fn(), previewCouponAction: vi.fn() }));

vi.mock("./tier-card", () => ({ TierChoiceCard: () => null }));

const { CheckoutForm } = await import("./checkout-form");

const draw = (inProgress: null | Record<number, never>) =>
  renderToStaticMarkup(
    <CheckoutForm
      openGamePlans={[]}
      sleeperLeagueId="1"
      leagueName="L"
      linkUsername={null}
      products={[{ slug: "p", name: "Review", price_cents: 1000 } as never]}
      initialSlug="p"
      teams={[{ sleeperRosterId: 1, teamName: "T", record: { wins: 1, losses: 0, ties: 0 } } as never]}
      initialRosterId={1}
      methods={["stripe"]}
      couponsEnabled={false}
      inProgress={inProgress}
      sourceSlug={null}
    />,
  );

it("says the check failed", () => {
  const sentence = "We could not check whether a review of this team is already in progress.";
  expect(draw(null)).toContain(sentence);
  expect(draw({})).not.toContain(sentence);
});
