import { fakeDocument, FakeEvent, FakeInput, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const { approve } = vi.hoisted(() => ({ approve: vi.fn(async () => ({ ok: true, discord: "off" })) }));
// The fake form is not one Node's FormData can read; React builds one on submit.
vi.stubGlobal("FormData", class {});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/admin/brief-desk/actions", () => ({
  applyBriefBackfill: vi.fn(),
  approveBriefEdition: approve,
  archiveBriefEdition: vi.fn(),
  rejectBriefEdition: vi.fn(),
  saveEditionReviewTicks: vi.fn(),
  saveEditionText: vi.fn(),
}));
vi.mock("@/components/beacon-brief/article-markdown", () => ({ ArticleMarkdown: () => null }));

const { EditionReview } = await import("./edition-review");

const relay = (id: string) => ({
  id,
  slug: id,
  headline: `Report ${id}`,
  kind: "news",
  facts: [],
  timeline: null,
  status: "retracted",
  sourceHandle: "h",
  sourcePostedAt: "2026-12-01T00:00:00Z",
});

const element = (ids: string[], missing: string[] = []) => (
  <EditionReview
    editionId="e"
    status="in_review"
    slug="s"
    articleTitle="The live title"
    draft={
      {
        title: "t",
        slug: "s",
        meta_description: "m",
        tl_dr: "d",
        format_note: "f",
        sections: [
          { id: "one", heading: "H", body_md: "b", icon: "injury", relay_ids: ids, block_refs: [], citations: [] },
        ],
        blocks: [],
        games: [],
        faq: [],
      } as never
    }
    draftError={null}
    validation={{ errors: [], warnings: [], word_count: 1, missing_data: missing }}
    researchLog={[]}
    relays={Object.fromEntries(ids.map((id) => [id, relay(id)]))}
    ticks={[]}
    reviewerNotes={[]}
    discordDefault={false}
  />
);

const settle = (fn: () => void) =>
  act(async () => {
    fn();
    await new Promise((done) => setTimeout(done, 5));
  });

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

describe("approving an edition that cites a retracted Relay", () => {
  it("ties the tick to the Relays it was given for, and says why it is needed", async () => {
    const container = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(container);
    const root = createRoot(container as unknown as Element);
    unmount = async () => {
      await act(async () => root.unmount());
      fakeDocument.body.removeChild(container);
    };
    await settle(() => root.render(element(["a"])));

    const box = () => container.querySelector("input[required]") as unknown as FakeInput;
    const form = () => container.querySelector("form[novalidate]") as FakeElement;
    const submit = () => settle(() => void form().dispatchEvent(new FakeEvent("submit")));
    const tick = () =>
      settle(() => {
        // Past React's own setter, as a real click is.
        Object.getOwnPropertyDescriptor(FakeInput.prototype, "checked")!.set!.call(box(), true);
        box().dispatchEvent(new FakeEvent("click", { button: 0 }));
      });

    expect(form()).not.toBeNull();
    expect(box().getAttribute("aria-describedby")).toMatch(/-retracted$/);
    await submit();
    expect(container.querySelector("[role=alert]")?.textContent).toContain("Tick the box");

    await tick();
    expect(box().checked).toBe(true);
    await settle(() => root.render(element(["a", "b"])));
    expect(box().checked).toBe(false);
    await submit();
    expect(approve).not.toHaveBeenCalled();

    await tick();
    await submit();
    expect(approve).toHaveBeenCalledWith("e", expect.objectContaining({ acknowledgedRetracted: ["a", "b"] }));
    expect(container.querySelector("[role=status]")?.textContent).toBe(
      "Approved and published. The Discord post was not queued because Discord posting is off in Settings.",
    );
  });
});

describe("approving an edition with data missing", () => {
  it("names it at the button, needs the tick, and starts the title box from the live title", async () => {
    approve.mockClear();
    const container = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(container);
    const root = createRoot(container as unknown as Element);
    unmount = async () => {
      await act(async () => root.unmount());
      fakeDocument.body.removeChild(container);
    };
    await settle(() => root.render(element([], ["Game cards are missing: building the game data failed."])));

    const form = () => container.querySelector("form[novalidate]") as FakeElement;
    expect(form().textContent).toContain("Game cards are missing: building the game data failed.");
    const submit = () => settle(() => void form().dispatchEvent(new FakeEvent("submit")));
    const box = () => container.querySelector("input[required]") as unknown as FakeInput;
    expect(box().getAttribute("aria-describedby")).toMatch(/-missing /);
    await submit();
    expect(container.querySelector("[role=alert]")?.textContent).toContain("missing data");
    expect(approve).not.toHaveBeenCalled();

    await settle(() => {
      Object.getOwnPropertyDescriptor(FakeInput.prototype, "checked")!.set!.call(box(), true);
      box().dispatchEvent(new FakeEvent("click", { button: 0 }));
    });
    await submit();
    expect(approve).toHaveBeenCalledWith(
      "e",
      expect.objectContaining({ acknowledgedMissing: ["Game cards are missing: building the game data failed."] }),
    );
    expect(container.textContent).toContain("The live title");
    expect((container.querySelector("textarea[maxlength]") as unknown as { value: string }).value).toBe("The live title");
  });
});
