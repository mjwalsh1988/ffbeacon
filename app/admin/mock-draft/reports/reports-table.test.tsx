import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReportRowView } from "./reports-table";

type Dialog = {
  title: string;
  confirmLabel: string;
  tone?: string;
  focusCancel?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

const h = vi.hoisted(() => ({
  dismiss: vi.fn(),
  remove: vi.fn(),
  mute: vi.fn(),
  dialog: null as unknown,
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("./actions", () => ({
  dismissChatReport: h.dismiss,
  removeChatMessage: h.remove,
  muteChatSender: h.mute,
}));
vi.mock("@/components/confirm-dialog", () => ({
  ConfirmDialog: (props: unknown) => {
    h.dialog = props;
    return <div role="dialog" />;
  },
}));

const { ReportsTable } = await import("./reports-table");

const SENDER = "33333333-3333-4333-8333-333333333333";

function row(id: string, extra: Partial<ReportRowView> = {}): ReportRowView {
  return {
    id,
    messageId: "m1",
    text: "a line",
    roomName: "Friday Mock",
    roomCode: "abc",
    senderId: SENDER,
    senderName: "Sam",
    sentAt: "2026-12-31T00:30:00+00:00",
    sentLabel: "Dec 30, 7:30 PM EST",
    roomClosed: false,
    badge: null,
    reporterName: "Jo",
    reason: null,
    reportCount: 1,
    reportedAt: "2026-12-31T01:00:00+00:00",
    timeLabel: "Dec 30, 8:00 PM EST",
    resolvedAt: null,
    handledLabel: null,
    state: "open",
    open: true,
    removed: false,
    ...extra,
  };
}

let container: FakeElement;
let root: Root;

const all = (name: string) => container.all().filter((el) => el.nodeName === name);
const names = () => all("BUTTON").map((el) => el.getAttribute("aria-label")!);
const button = (start: string) => all("BUTTON").find((el) => el.getAttribute("aria-label")!.startsWith(start))!;
const dialog = () => h.dialog as Dialog | null;
const said = () => all("P").filter((el) => el.getAttribute("aria-live")).map((el) => el.textContent).join("");
const show = (reports: ReportRowView[], view: "waiting" | "handled" = "waiting") =>
  act(async () => root.render(<ReportsTable reports={reports} view={view} caption="Reports" />));
const press = (start: string) =>
  act(async () => {
    button(start).dispatchEvent(new FakeEvent("click", { button: 0 }));
  });

beforeEach(() => {
  h.dialog = null;
  for (const fn of [h.dismiss, h.remove, h.mute]) fn.mockReset().mockResolvedValue({ ok: true });
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  root = createRoot(container as unknown as Element);
});

afterEach(async () => {
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
});

describe("ReportsTable", () => {
  it("links to that one account and shows no email", async () => {
    await show([row("a")]);
    expect(all("A")[0]!.getAttribute("href")).toBe(`/admin/system/accounts?account=${SENDER}`);
    expect(all("A")[0]!.textContent).toBe("Account of Sam");
    expect(container.textContent).not.toContain("@");
    expect(container.textContent).toContain("By Jo");
  });

  it("offers Close reports for a removed message with open reports, without a confirm", async () => {
    await show([row("a", { removed: true, state: "removed" })]);
    expect(button("Dismiss")).toBeUndefined();
    await press("Close reports of the removed message from Sam");
    expect(dialog()).toBeNull();
    expect(h.remove).toHaveBeenCalledWith("a");
    expect(said()).toBe("Closed the reports of the message from Sam in room Friday Mock.");
  });

  it("says how many reports a dismissal closed and takes every row of the message", async () => {
    h.dismiss.mockResolvedValue({ ok: true, count: 2 });
    await show([row("a"), row("b", { reporterName: "Al" })]);
    await press("Dismiss");
    expect(said()).toBe("Dismissed 2 reports of the message from Sam in room Friday Mock.");
    expect(all("TR").filter((tr) => tr.getAttribute("role") === "row" && tr.textContent.includes("By "))).toHaveLength(0);
  });

  it("asks in a dialog that starts on Cancel before removing", async () => {
    await show([row("a")]);
    await press("Remove message");
    expect(dialog()).toMatchObject({ title: "Remove this message?", confirmLabel: "Remove", tone: "danger", focusCancel: true });
    expect(h.remove).not.toHaveBeenCalled();
    await act(async () => dialog()!.onCancel());
    expect(h.remove).not.toHaveBeenCalled();
    await press("Remove message");
    await act(async () => dialog()!.onConfirm());
    expect(h.remove).toHaveBeenCalledWith("a");
    expect(said()).toBe("Removed the message from Sam in room Friday Mock.");
  });

  it("gives every button its own name, described by the message", async () => {
    await show([row("a"), row("b", { messageId: "m2", sentLabel: "Dec 30, 7:31 PM EST" })]);
    expect(new Set(names()).size).toBe(names().length);
    for (const el of all("BUTTON")) {
      const id = el.getAttribute("aria-describedby")!;
      expect(fakeDocument.getElementById(id)?.textContent).toBe("a line");
    }
  });

  it("mutes after a confirm", async () => {
    await show([row("a")]);
    await press("Mute Sam in room Friday Mock");
    expect(dialog()).toMatchObject({ title: "Mute Sam?", confirmLabel: "Mute", tone: "danger", focusCancel: true });
    await act(async () => dialog()!.onConfirm());
    expect(h.mute).toHaveBeenCalledWith("a");
    expect(said()).toBe("Muted Sam in room Friday Mock.");
  });

  it("says the room is closed in place of the mute button", async () => {
    await show([row("a", { roomClosed: true })]);
    expect(button("Mute")).toBeUndefined();
    expect(container.textContent).toContain("Room closed");
  });

  it("labels when a report was made and when it was handled", async () => {
    await show(
      [row("a", { open: false, state: "dismissed", handledLabel: "Dec 31, 9:00 AM EST" })],
      "handled",
    );
    expect(container.textContent).toContain("Reported Dec 30, 8:00 PM EST");
    expect(container.textContent).toContain("Handled Dec 31, 9:00 AM EST");
  });
});
