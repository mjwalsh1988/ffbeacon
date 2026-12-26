import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { type } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const { archive } = vi.hoisted(() => ({ archive: vi.fn() }));
vi.mock("@/components/confirm-dialog", () => ({
  ConfirmDialog: ({ description, onConfirm }: { description: unknown; onConfirm: () => void }) =>
    createElement("div", null, String(description), createElement("button", { onClick: onConfirm }, "Confirm")),
}));
vi.mock("@/app/admin/beacon-brief/actions", () => ({
  archiveBriefArticle: archive,
  deleteArticle: vi.fn(),
  getArticleDetail: vi.fn(async () => ({ players: [], teams: [], revisions: [] })),
  searchPlayers: vi.fn(),
  updateArticleAssignments: vi.fn(),
  updateArticleContent: vi.fn(),
}));
vi.mock("next/link", () => ({ default: "a" }));

const { ArticlesManager } = await import("./articles-manager");
const { updateArticleContent } = await import("@/app/admin/beacon-brief/actions");

// React reads a select's options on mount, which the shared fake DOM lacks.
Object.defineProperty(Object.getPrototypeOf(fakeDocument.createElement("select")), "options", {
  configurable: true,
  get(this: FakeElement) {
    return this.querySelectorAll("option");
  },
});

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  fakeDocument.activeElement = fakeDocument.body;
});

/** Mount one article's row and open its editor. */
async function open(isBrief: boolean, status = "published"): Promise<FakeElement> {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () =>
    root.render(
      createElement(ArticlesManager, {
        categories: [],
        teams: [],
        articles: [
          {
            id: "a",
            title: "Week 3",
            slug: "week-3",
            status,
            isBrief,
            editionId: isBrief ? "e1" : null,
            category_id: null,
            tags: [],
            tl_dr: null,
            meta_description: null,
            content_md: "Body",
            assignedTeams: [],
            assignedPlayers: [],
            hasDiscordPost: false,
          },
        ],
      }),
    ),
  );
  unmount = async () => {
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  };
  const edit = container.querySelectorAll("button").find((b) => b.textContent === "Edit")!;
  await act(async () => {
    edit.dispatchEvent(new FakeEvent("click", { button: 0 }));
  });
  return container;
}

const buttons = (c: FakeElement) => c.querySelectorAll("button").map((b) => b.textContent);

describe("the article editor", () => {
  it("gives a live Brief a desk link and Archive, with no content form", async () => {
    const c = await open(true);
    expect(buttons(c)).not.toContain("Save content");
    expect(buttons(c)).toContain("Archive this Brief");
    expect(buttons(c)).toContain("Delete article permanently");
    const link = c.querySelectorAll("a")[0];
    expect(link.textContent).toBe("Open this Brief on the Brief desk");
    expect(link.getAttribute("href")).toBe("/admin/brief-desk/editions/e1");
  });

  const find = (c: FakeElement, name: string) =>
    c.querySelectorAll("button").find((b) => b.textContent === name)!;
  const press = async (button: FakeElement) => {
    await act(async () => {
      button.dispatchEvent(new FakeEvent("click", { button: 0 }));
    });
  };

  it("archives only after confirming, then focuses the result", async () => {
    archive.mockReset().mockResolvedValue({ ok: true });
    const c = await open(true);
    await press(find(c, "Archive this Brief"));
    expect(archive).not.toHaveBeenCalled();
    expect(c.textContent).toContain("no admin page can put it back");
    await press(find(c, "Confirm"));
    expect(archive).toHaveBeenCalledWith("a");
    const focused = fakeDocument.activeElement as FakeElement;
    expect(focused.getAttribute("role")).toBe("status");
    expect(focused.textContent).toBe("Brief archived.");
  });

  it("keeps focus on a button that stays usable when the archive fails", async () => {
    let finish!: (result: { ok: false; error: string }) => void;
    archive.mockReset().mockReturnValue(new Promise((done) => (finish = done)));
    const c = await open(true);
    const button = find(c, "Archive this Brief");
    button.focus();
    await press(button);
    await press(find(c, "Confirm"));
    expect(button.getAttribute("disabled")).toBeNull();
    expect(button.getAttribute("aria-disabled")).toBe("true");
    // Pressed again while the first request runs: no second dialog.
    await press(button);
    expect(find(c, "Confirm")).toBeUndefined();
    await act(async () => finish({ ok: false, error: "no" }));
    expect(fakeDocument.activeElement).toBe(button);
    expect(c.textContent).toContain("Failed: no");
    expect(c.textContent).not.toContain("Brief archived.");
  });

  it("offers no Archive for a Brief that is not live", async () => {
    const c = await open(true, "in_review");
    expect(buttons(c)).not.toContain("Archive this Brief");
    expect(buttons(c)).not.toContain("Save content");
  });

  async function typeTitle(c: FakeElement, value: string) {
    const input = c.all().find((el) => el.nodeName === "INPUT")!;
    await type(input, value);
    return input;
  }

  it("asks before closing drops unsaved writing", async () => {
    const c = await open(false);
    await typeTitle(c, "Week 3 rewritten");
    await press(find(c, "Close"));
    expect(c.textContent).toContain('What you changed in "Week 3" is not saved.');
    expect(buttons(c)).toContain("Save content");
    await press(find(c, "Confirm"));
    expect(buttons(c)).not.toContain("Save content");
  });

  it("closes without asking once the writing is saved", async () => {
    vi.mocked(updateArticleContent).mockResolvedValue({ ok: true });
    const c = await open(false);
    await typeTitle(c, "Week 3 rewritten");
    await press(find(c, "Save content"));
    await press(find(c, "Close"));
    expect(c.textContent).not.toContain("is not saved");
    expect(buttons(c)).not.toContain("Save content");
  });

  it("keeps the content form for other articles", async () => {
    const c = await open(false);
    expect(buttons(c)).toContain("Save content");
    expect(buttons(c)).not.toContain("Archive this Brief");
  });
});
