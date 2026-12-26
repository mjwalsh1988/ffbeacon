import {
  active,
  all,
  click,
  fire,
  mount,
  tick,
  type,
  unmount,
  pageText,
} from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectNotice } from "@/app/my-beacon/account/connect-notice";
import { AttachmentUploader } from "@/components/admin/attachment-uploader";
import { ModerationManager } from "@/components/admin/beacon-brief/moderation-manager";
import { ArticlesManager } from "@/components/admin/beacon-brief/articles-manager";
import { fakeDocument, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { connectReturnMessage } from "./auth/account-error-messages";
import { LOST_ACTION, LOST_CHECK, LOST_ORDER_FILE } from "./lost-connection";

const h = vi.hoisted(() => ({
  refresh: vi.fn(),
  upload: vi.fn(),
  searchPlayers: vi.fn(),
  getArticleDetail: vi.fn(),
  archive: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: h.refresh }),
}));
vi.mock("@/app/admin/orders/actions", () => ({
  requestAttachmentUploadAction: async () => ({ ok: true, path: "p", token: "t", deliverableId: "d" }),
  retryAttachmentUploadAction: vi.fn(),
  finalizeAttachmentAction: vi.fn(),
  deleteDeliverableAction: vi.fn(),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ storage: { from: () => ({ uploadToSignedUrl: h.upload }) } }),
}));
vi.mock("@/app/admin/beacon-brief/actions", () => ({
  searchPlayers: h.searchPlayers,
  getArticleDetail: h.getArticleDetail,
  archiveBriefArticle: h.archive,
  deleteArticle: h.remove,
}));
// The fake DOM cannot draw a select, and the dialog is not under test.
vi.mock("@/components/confirm-dialog", () => ({
  ConfirmDialog: ({ confirmLabel, onConfirm }: { confirmLabel: string; onConfirm: () => void }) => (
    <button type="button" onClick={onConfirm}>
      {confirmLabel}
    </button>
  ),
}));

const element = (name: string) => all().filter((el) => el.nodeName === name);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("connect notice", () => {
  it("takes focus, so it is read, and takes its code off the address", async () => {
    const replaceState = vi.fn();
    vi.stubGlobal("window", {
      ...window,
      location: { href: "https://ffbeacon.com/my-beacon/account?connect_error=in_use" },
      history: { replaceState },
    });
    const message = connectReturnMessage("in_use")!;
    await mount(<ConnectNotice message={message} />);
    expect(message).toBe("That account is already connected to an FF Beacon account.");
    expect(active().textContent).toBe(message);
    expect(replaceState).toHaveBeenCalledWith(null, "", "/my-beacon/account");
  });
});

describe("attachment upload that drops", () => {
  it("says to reload and retry, and does not refresh the page", async () => {
    h.upload.mockResolvedValue({ error: { message: "Failed to fetch" } });
    await mount(<AttachmentUploader orderId="o" pendingRows={[]} />);
    const input = element("INPUT")[0]!;
    Object.assign(input, { files: [{ name: "a.pdf", size: 10, type: "application/pdf" }] });
    await fire(input, "change");
    await tick();
    expect(pageText()).toContain(
      "The upload did not finish. Save any open section, then reload the page and press Retry on that file.",
    );
    expect(h.refresh).not.toHaveBeenCalled();
  });
});

describe("a player search with no answer", () => {
  it("says the search did not go through, not that nobody was found", async () => {
    h.searchPlayers.mockRejectedValue(new TypeError("Failed to fetch"));
    await mount(
      <ModerationManager
        teams={[]}
        items={[
          {
            type: "player_match",
            id: "m",
            created_at: "2026-12-25T00:00:00Z",
            rawName: "Jalin Hyatt",
            reason: null,
            candidates: [],
            articleTitle: null,
            articleSlug: null,
            articleReady: true,
            relayStatus: "published",
            post: null,
          },
        ]}
      />,
    );
    await type(element("INPUT")[0]!, "Hyatt");
    await click(element("BUTTON").find((el) => el.textContent.startsWith("Search"))!);
    expect(pageText()).toContain("The search did not go through. Try again.");
    expect(pageText()).not.toContain("No players found");
  });
});

describe("the other sentences for a lost answer", () => {
  it("never tells an order editor or an article editor to reload over typed text", () => {
    expect(LOST_ORDER_FILE.error).toContain("Save any open section, then reload the page to check.");
    expect(LOST_CHECK.error).toBe(
      "The answer did not arrive, so the change may or may not have been made. Check in a new tab before you try again.",
    );
    expect(LOST_ACTION.error).not.toMatch(/saved|reload/i);
  });
});

// React reads a select's options on mount, which the shared fake DOM lacks.
Object.defineProperty(Object.getPrototypeOf(fakeDocument.createElement("select")), "options", {
  configurable: true,
  get(this: FakeElement) {
    return this.querySelectorAll("option");
  },
});

const press = (name: string) => click(element("BUTTON").find((el) => el.textContent === name)!);

async function openArticle() {
  await mount(
    <ArticlesManager
      categories={[]}
      teams={[]}
      articles={[
        {
          id: "a",
          title: "News",
          status: "draft",
          category_id: null,
          tags: [],
          assignedTeams: [],
          assignedPlayers: [],
          hasDiscordPost: false,
        } as unknown as Parameters<typeof ArticlesManager>[0]["articles"][number],
      ]}
    />,
  );
  await press("Edit");
}

describe("article details that do not load", () => {
  it("says so, keeps the assignments unsaveable, and loads on a retry", async () => {
    h.getArticleDetail
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue({ players: [], teams: [], revisions: [] });
    await openArticle();
    expect(pageText()).toContain("The teams, players and history did not load.");
    expect(pageText()).not.toContain("Loading...");
    expect(element("BUTTON").find((el) => el.textContent === "Save assignments")!.disabled).toBe(true);

    await press("Load details again");
    expect(pageText()).not.toContain("did not load");
    expect(active().textContent).toBe("Teams, players and history loaded.");
    expect(element("BUTTON").find((el) => el.textContent === "Save assignments")!.disabled).toBe(false);
  });

  it("does not say to reload when a delete gets no answer", async () => {
    h.getArticleDetail.mockResolvedValue({ players: [], teams: [], revisions: [] });
    h.remove.mockRejectedValue(new TypeError("Failed to fetch"));
    await openArticle();
    await press("Delete article permanently");
    await press("Delete article");
    expect(pageText()).toContain(`Failed: ${LOST_CHECK.error}`);
  });
});
