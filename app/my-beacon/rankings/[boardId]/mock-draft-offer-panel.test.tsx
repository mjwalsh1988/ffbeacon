import {
  active,
  byRole,
  click,
  description,
  fire,
  mount,
  pageText,
  queryRole,
  type,
  unmount,
  all,
} from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OfferResult } from "./mock-draft-offer-actions";

const actions = vi.hoisted(() => ({ offerBoard: vi.fn(), withdrawBoard: vi.fn() }));
vi.mock("./mock-draft-offer-actions", () => actions);

import { MockDraftOfferPanel } from "./mock-draft-offer-panel";

beforeEach(() => {
  vi.useFakeTimers();
  actions.offerBoard.mockReset();
  actions.withdrawBoard.mockReset();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const open = (initialLabel: string | null) =>
  mount(
    createElement(MockDraftOfferPanel, {
      boardId: "b",
      boardName: "My board",
      initialLabel,
      defaultLabel: "Mike's Rankings",
    }),
  );
const toggle = () => byRole("switch", "Offer this board in mock drafts");
const field = () => all().find((el) => el.nodeName === "INPUT")!;
const value = () => (field() as unknown as { value: string }).value;
const status = () => byRole("status").textContent;

describe("MockDraftOfferPanel", () => {
  it("publishes and unpublishes, keeping focus on the switch", async () => {
    actions.offerBoard.mockResolvedValue({ ok: true, label: "Mike's Rankings" });
    actions.withdrawBoard.mockResolvedValue({ ok: true, label: null });
    await open(null);
    expect(queryRole("button", "Save name")).toBeNull();

    await click(toggle());
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    expect(status()).toBe("This board is offered in mock drafts. Board: My board.");
    expect(active()).toBe(toggle());

    await click(toggle());
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    expect(status()).toBe("This board is no longer offered. Board: My board.");
    expect(active()).toBe(toggle());
  });

  it("says Saving, keeps the button and its focus, and keeps what was typed meanwhile", async () => {
    let answer!: (result: OfferResult) => void;
    actions.offerBoard.mockReturnValue(new Promise<OfferResult>((done) => (answer = done)));
    await open("Old name");
    await type(field(), "New name");
    const save = byRole("button", "Save name");
    await click(save);
    expect(save.textContent).toBe("Saving");

    await type(field(), "Newer name");
    save.focus();
    await act(async () => answer({ ok: true, label: "New name" }));
    expect(value()).toBe("Newer name");
    expect(byRole("button", "Save name")).toBe(save);
    expect(active()).toBe(save);
    expect(status()).toBe("Name saved. Board: My board.");
  });

  it("leaves focus on Save name when nothing is left to save", async () => {
    actions.offerBoard.mockResolvedValue({ ok: true, label: "New name" });
    await open("Old name");
    await type(field(), "New name");
    await click(byRole("button", "Save name"));
    expect(active()).toBe(byRole("button", "Save name"));
    expect(active().getAttribute("aria-disabled")).toBe("true");
  });

  it("ties a refused name to the field until the next edit", async () => {
    actions.offerBoard.mockResolvedValue({
      ok: false,
      error: "Give it a name people see.",
      field: "name",
    });
    await open(null);
    await click(toggle());
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(description(field())).toBe("Give it a name people see.");

    await type(field(), "A name");
    expect(field().getAttribute("aria-invalid")).toBeNull();
    expect(field().getAttribute("aria-describedby")).toBeNull();
    expect(status()).toBe("");
  });

  it("moves focus to the switch when a lost permission removes the offer", async () => {
    actions.offerBoard.mockResolvedValue({
      ok: false,
      error: "You can no longer offer boards in mock drafts.",
      removed: true,
    });
    await open("Old name");
    await type(field(), "New name");
    await click(byRole("button", "Save name"));
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    expect(queryRole("button", "Save name")).toBeNull();
    expect(active()).toBe(toggle());
    expect(status()).toBe("You can no longer offer boards in mock drafts.");
  });

  it("puts the switch back and says so when the request never comes back", async () => {
    actions.withdrawBoard.mockRejectedValue(new Error("network"));
    await open("Old name");
    await fire(toggle(), "click", { button: 0 });
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    expect(pageText()).toContain("We could not confirm that change.");
  });
});
