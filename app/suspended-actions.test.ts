/**
 * A suspended account gets the refusal from each family of server actions,
 * with no rate limit claim, no Sleeper request and no database work.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const MESSAGE = "refused";
const h = vi.hoisted(() => ({
  refusal: null as string | null,
  from: vi.fn(),
  rpc: vi.fn(),
  claim: vi.fn(async () => false),
  sleeper: vi.fn(),
  stripe: vi.fn(),
}));

function client() {
  return {
    auth: {
      getUser: async () => ({ data: { user: { id: "u1" } } }),
      getClaims: async () => ({ data: { claims: { sub: "u1" } } }),
    },
    from: h.from,
    rpc: h.rpc,
  };
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  suspendedRefusal: async () => h.refusal,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => client(),
  createAdminClient: () => client(),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => client() }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: h.claim }));
vi.mock("@/lib/sleeper", () => ({
  getSleeperUser: h.sleeper,
  getSleeperLeagues: h.sleeper,
  getSleeperLeaguesOrNull: h.sleeper,
  currentNflSeason: () => "2026",
}));
vi.mock("@/lib/stripe/client", () => ({
  stripeConfigured: () => true,
  stripeRequest: h.stripe,
  expireCheckoutSession: h.stripe,
  retrieveCheckoutSession: h.stripe,
}));

import { addBookmark, listBookmarks } from "@/app/actions/bookmarks";
import { saveSleeperHandle } from "@/app/actions/sleeper-handle";
import { followProfile } from "@/app/u/[handle]/follow-actions";
import { createComment } from "@/app/u/[handle]/comment-actions";
import { saveProfile } from "@/app/my-beacon/profile/actions";
import { saveAccent } from "@/app/my-beacon/beacon-profile/actions";
import { createPost } from "@/app/my-beacon/beacon-profile/wall-actions";
import { createBoard } from "@/app/my-beacon/rankings/actions";
import { deleteTracker } from "@/app/my-beacon/draft-tracker/actions";
import { claimGuestBoardAction } from "@/app/tools/custom-rankings/actions";
import { listImportLeagues } from "@/app/tools/trade-calculator/import-actions";
import { findCalculatorLeagues } from "@/app/tools/trade-calculator/league-picker-actions";

import {
  cancelOwnOrderAction,
  createOrderAction,
  previewCouponAction,
  reportManualPaymentAction,
  startStripeCheckoutAction,
  switchPaymentMethodAction,
  updateIntakeAction,
} from "@/app/actions/commerce";
import { findAlsoFreeLeagues, loadWaiverFreeAgents, priceWaiverBid } from "@/app/actions/waivers";
import {
  declineSuggestion,
  findLeagueTrade,
  findPortfolioTrade,
  listSavedSuggestions,
  removeSavedSuggestion,
  saveSuggestion,
} from "@/app/actions/trade-finder";
import {
  connectSleeperLeagues,
  fetchLeagueFreeAgents,
  fetchMarketCell,
  fetchPlayerOutlook,
  runAllLeagueBids,
  runLeagueBid,
  syncConnectedLeague,
} from "@/app/tools/faab/actions";
import { connectBreakdownLeagues, syncBreakdownLeague } from "@/app/tools/who-should-i-start/actions";

const ID = "11111111-1111-4111-8111-111111111111";
const KEY = "tf1-1-1x1-0123abcd";
const LEAGUE = { sleeperLeagueId: "123" };

const CASES: [string, () => Promise<unknown>][] = [
  ["listBookmarks", () => listBookmarks()],
  ["addBookmark", () => addBookmark("/rankings", "Rankings")],
  ["saveSleeperHandle", () => saveSleeperHandle({ username: "someone" })],
  ["followProfile", () => followProfile(ID)],
  ["createComment", () => createComment(ID, "Hello")],
  ["saveProfile", () => saveProfile({ firstName: "", lastName: "", displayName: "A", bio: "" })],
  ["saveAccent", () => saveAccent("violet")],
  ["createPost", () => createPost("Hello")],
  ["createBoard", () => createBoard("Board", "overall")],
  ["deleteTracker", () => deleteTracker(ID)],
  ["claimGuestBoardAction", () => claimGuestBoardAction()],
  ["listImportLeagues", () => listImportLeagues()],
  ["findCalculatorLeagues", () => findCalculatorLeagues({ username: "someone" })],
  ["startStripeCheckoutAction", () => startStripeCheckoutAction(ID)],
  ["switchPaymentMethodAction", () => switchPaymentMethodAction(ID, "paypal")],
  ["cancelOwnOrderAction", () => cancelOwnOrderAction(ID)],
  ["reportManualPaymentAction", () => reportManualPaymentAction(ID, "ref")],
  ["previewCouponAction", () => previewCouponAction("review", "CODE")],
  ["createOrderAction", () => createOrderAction({
    kind: "trade-review",
    shareId: ID,
    productSlug: "review",
    paymentMethod: "stripe",
    expectedCents: 1000,
    couponCode: "",
    intake: { notes: "" },
  })],
  ["loadWaiverFreeAgents", () => loadWaiverFreeAgents({ ...LEAGUE, formatSlug: "dynasty", sourceSlug: null })],
  ["priceWaiverBid", () => priceWaiverBid({ ...LEAGUE, playerId: "4046", sourceSlug: null })],
  ["findAlsoFreeLeagues", () => findAlsoFreeLeagues({ ...LEAGUE, playerId: "4046" })],
  ["findLeagueTrade", () => findLeagueTrade(LEAGUE)],
  ["findPortfolioTrade", () => findPortfolioTrade({ sleeperLeagueIds: ["123"], sleeperUserId: "9" })],
  ["saveSuggestion", () => saveSuggestion({ ...LEAGUE, suggestion: {} })],
  ["removeSavedSuggestion", () => removeSavedSuggestion({ ...LEAGUE, suggestionKey: KEY })],
  ["listSavedSuggestions", () => listSavedSuggestions()],
  ["fetchPlayerOutlook", () => fetchPlayerOutlook({ playerId: ID, formatSlug: "dynasty" })],
  ["fetchMarketCell", () => fetchMarketCell({ leagueKind: "redraft", superflex: null, position: null, phase: null, bidders: "any" })],
  ["fetchLeagueFreeAgents", () => fetchLeagueFreeAgents({ ...LEAGUE, formatSlug: "dynasty", sourceSlug: null })],
  ["connectSleeperLeagues", () => connectSleeperLeagues({ season: "2026", username: "someone" })],
  ["syncConnectedLeague", () => syncConnectedLeague({ ...LEAGUE, sleeperUserId: "9" })],
  ["runLeagueBid", () => runLeagueBid({ ...LEAGUE, sleeperRosterId: 1, candidateSleeperId: "4046", needLevel: "medium" })],
  ["runAllLeagueBids", () => runAllLeagueBids({ sleeperUserId: "9", sleeperLeagueIds: ["123"], candidateSleeperId: "4046", needLevel: "medium" })],
  ["connectBreakdownLeagues", () => connectBreakdownLeagues({ season: "2026", username: "someone" })],
  ["syncBreakdownLeague", () => syncBreakdownLeague({ ...LEAGUE, sleeperUserId: "9" })],
];

beforeEach(() => {
  vi.clearAllMocks();
  h.refusal = MESSAGE;
});

describe("a suspended account", () => {
  it.each(CASES)("is refused by %s before any work", async (name, run) => {
    const result = (await run()) as { ok: boolean; error?: string; message?: string };
    expect(result.ok).toBe(false);
    // An accent the palette refuses is turned away by validation first.
    if (name !== "saveAccent") expect(result.error ?? result.message).toBe(MESSAGE);
    expect(h.stripe).not.toHaveBeenCalled();
    expect(h.from).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.claim).not.toHaveBeenCalled();
    expect(h.sleeper).not.toHaveBeenCalled();
  });
});

describe("a suspended account, where the answer carries no sentence", () => {
  it("cannot record a pass on a trade", async () => {
    expect(await declineSuggestion({ ...LEAGUE, suggestionKey: KEY })).toEqual({
      ok: false,
      stored: false,
    });
    expect(h.from).not.toHaveBeenCalled();
  });

  it("cannot add questions to an order", async () => {
    // The intake is validated first, so an empty one never reaches the order.
    expect(await updateIntakeAction(ID, {})).toMatchObject({ ok: false });
    expect(h.from).not.toHaveBeenCalled();
    expect(h.stripe).not.toHaveBeenCalled();
  });
});

describe("an active account", () => {
  it("is not refused", async () => {
    h.refusal = null;
    const result = await findCalculatorLeagues({ username: "someone" });
    expect(h.claim).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: false, reason: "rate-limited" });
  });
});
