import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, isValidElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomRowView } from "./rooms-table";

type Dialog = {
  title: string;
  description: ReactNode;
  confirmLabel: string;
  tone?: string;
  focusCancel?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

const h = vi.hoisted(() => ({ remove: vi.fn(), dialog: null as unknown }));
vi.mock("./actions", () => ({ deleteMockDraftRoom: h.remove }));
vi.mock("@/components/confirm-dialog", () => ({
  ConfirmDialog: (props: unknown) => {
    h.dialog = props;
    return <div role="dialog" />;
  },
}));

const { RoomsTable } = await import("./rooms-table");

function room(id: string, extra: Partial<RoomRowView> = {}): RoomRowView {
  return {
    id,
    name: "Friday Mock",
    code: `code${id}`,
    ownerName: "Sam",
    status: "lobby",
    createdAt: "2026-12-31T00:30:00+00:00",
    createdLabel: "Dec 30, 2026, 7:30 PM EST",
    pickCount: 0,
    ...extra,
  };
}

let container: FakeElement;
let root: Root;

const all = (name: string) => container.all().filter((el) => el.nodeName === name);
const names = () => all("BUTTON").map((el) => el.getAttribute("aria-label")!);
const button = (code: string) => all("BUTTON").find((el) => el.getAttribute("aria-label")!.endsWith(code))!;
const dialog = () => h.dialog as Dialog;
const isOpen = () => all("DIV").some((el) => el.getAttribute("role") === "dialog");
const live = () => all("P").filter((el) => el.getAttribute("aria-live") === "polite");
const said = () => live().map((el) => el.textContent).join("");
const focused = () => (fakeDocument.activeElement as unknown as FakeElement | null)?.getAttribute("id");
const show = (rooms: RoomRowView[]) =>
  act(async () =>
    root.render(
      <>
        <h1 id="mock-draft-rooms-heading" tabIndex={-1}>
          Mock Draft Rooms
        </h1>
        <RoomsTable rooms={rooms} caption="All rooms" />
      </>,
    ),
  );
const press = (code: string) =>
  act(async () => {
    button(code).dispatchEvent(new FakeEvent("click", { button: 0 }));
  });
const confirm = async (code: string) => {
  await press(code);
  await act(async () => dialog().onConfirm());
};

beforeEach(() => {
  h.dialog = null;
  fakeDocument.activeElement = fakeDocument.body;
  h.remove.mockReset().mockResolvedValue({ ok: true, name: "Friday Mock" });
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  root = createRoot(container as unknown as Element);
});

afterEach(async () => {
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
});

describe("RoomsTable", () => {
  it("shows every figure, and names each button by room and code", async () => {
    await show([room("1", { status: "drafting", pickCount: 7 }), room("2", { status: "closed" })]);
    expect(names()).toEqual(["Delete room Friday Mock, code code1", "Delete room Friday Mock, code code2"]);
    for (const words of ["Sam", "Drafting", "Closed", "Dec 30, 2026, 7:30 PM EST", "7"]) {
      expect(container.textContent).toContain(words);
    }
  });

  it("asks first, and a cancel deletes nothing", async () => {
    await show([room("1")]);
    await press("code1");
    expect(dialog()).toMatchObject({
      title: "Delete this room?",
      confirmLabel: "Delete room",
      tone: "danger",
      focusCancel: true,
    });
    const { description } = dialog();
    const words = isValidElement(description) ? renderToStaticMarkup(description) : "";
    expect(words).toContain("Friday Mock, code code1.");
    expect(words).toContain(
      "The room, its picks, teams, chat messages, chat reports and all other records are removed permanently. This cannot be undone.",
    );
    expect(words).not.toContain("running right now");
    await act(async () => dialog().onCancel());
    expect(isOpen()).toBe(false);
    expect(h.remove).not.toHaveBeenCalled();
    expect(names()).toHaveLength(1);
  });

  it("deletes after the confirm, says so and moves focus to the next row", async () => {
    await show([room("1"), room("2"), room("3")]);
    await confirm("code2");
    expect(h.remove).toHaveBeenCalledExactlyOnceWith("2");
    expect(names()).toHaveLength(2);
    expect(said()).toBe("Deleted room Friday Mock.");
    expect(focused()).toBe("delete-room-3");
    await confirm("code3");
    expect(focused()).toBe("delete-room-1");
  });

  it("moves focus to the heading after the last row, with the live region still there", async () => {
    await show([room("1")]);
    await confirm("code1");
    expect(focused()).toBe("mock-draft-rooms-heading");
    expect(live()).toHaveLength(2);
    expect(said()).toBe("Deleted room Friday Mock.");
    expect(container.textContent).toContain("No rooms left on this page.");
  });

  it("puts the row and focus back, and says why, when the delete fails", async () => {
    h.remove.mockResolvedValue({ ok: false, error: "The room was not deleted. Try again." });
    await show([room("1"), room("2")]);
    await confirm("code1");
    expect(names()).toHaveLength(2);
    expect(focused()).toBe("delete-room-1");
    expect(said()).toBe("Room Friday Mock: The room was not deleted. Try again.");
  });

  it("shows a failure on screen with no live role, until the next delete starts", async () => {
    const shown = () => all("P").filter((el) => el.getAttribute("class")?.includes("text-signal-danger"));
    h.remove.mockResolvedValueOnce({ ok: false, error: "The room was not deleted. Try again." });
    await show([room("1"), room("2")]);
    expect(shown()).toHaveLength(0);
    await confirm("code1");
    expect(shown().map((el) => el.textContent)).toEqual([
      "Room Friday Mock: The room was not deleted. Try again.",
    ]);
    expect(shown()[0].getAttribute("aria-live")).toBeNull();
    expect(shown()[0].getAttribute("role")).toBeNull();
    h.remove.mockReturnValue(new Promise(() => {}));
    await confirm("code2");
    expect(shown()).toHaveLength(0);
  });

  it("does not pull focus back after a late failure once focus has moved", async () => {
    let finish = (_: unknown) => {};
    h.remove.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await show([room("1"), room("2"), room("3")]);
    await confirm("code1");
    expect(focused()).toBe("delete-room-2");
    button("code3").focus();
    await act(async () => finish({ ok: false, error: "The room was not deleted. Try again." }));
    expect(names()).toHaveLength(3);
    expect(focused()).toBe("delete-room-3");
  });

  it("returns focus after a late failure when it is still where the delete put it", async () => {
    let finish = (_: unknown) => {};
    h.remove.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await show([room("1"), room("2")]);
    await confirm("code1");
    expect(focused()).toBe("delete-room-2");
    await act(async () => finish({ ok: false, error: "The room was not deleted. Try again." }));
    expect(focused()).toBe("delete-room-1");
  });

  it("keeps the row away when the room was already gone", async () => {
    h.remove.mockResolvedValue({ ok: false, gone: true, error: "That room was already deleted." });
    await show([room("1"), room("2")]);
    await confirm("code1");
    expect(names()).toEqual(["Delete room Friday Mock, code code2"]);
    expect(said()).toBe("Room Friday Mock: That room was already deleted.");
  });

  it("does not open a second delete while one runs", async () => {
    let finish = (_: unknown) => {};
    h.remove.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await show([room("1"), room("2")]);
    await confirm("code1");
    expect(button("code2").getAttribute("aria-disabled")).toBe("true");
    await press("code2");
    expect(isOpen()).toBe(false);
    expect(said()).toBe("Still deleting the last room. Try again in a moment.");
    await act(async () => finish({ ok: true, name: "Friday Mock" }));
    expect(said()).toBe("Deleted room Friday Mock.");
  });

  it("says when there are no rooms", async () => {
    await show([]);
    expect(container.textContent).toContain("There are no mock draft rooms.");
  });
});
