/** The member's own list: loading, empty, failed and full, each in words. */
import "@/app/tools/trade-calculator/characterization-dom";
import {
  accessibleName, active, all, byRole, click, mount, pageText, unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/mock-draft/room-api", () => ({ callRoomApi: read }));
vi.mock("next/link", () => ({
  default: ({ href, className, children }: { href: string; className: string; children: React.ReactNode }) =>
    createElement("a", { href, className }, children),
}));
const { MyDrafts } = await import("./my-drafts");

const room = (over: object) => ({
  code: "abcde12345", name: "Friday draft", status: "live", teams: 12, formatName: "Superflex",
  currentPickNo: 39, at: "2026-12-31T02:05:00Z", ...over,
});
const answer = (over: object = {}) => ({
  ok: true, data: { open: [], finished: [], moreOpen: false, moreFinished: false, ...over },
});

beforeEach(() => {
  vi.useFakeTimers();
  read.mockReset();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const draw = () => mount(createElement(MyDrafts));
const links = () => all().filter((el) => el.nodeName === "A");

it("says it is loading, then that there are none", async () => {
  let finish: (value: unknown) => void = () => {};
  read.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await draw();
  expect(byRole("status").textContent).toBe("Loading your mock drafts.");
  finish(answer());
  await vi.advanceTimersByTimeAsync(1);
  await click(all()[0]!);
  expect(byRole("status").textContent).toBe("You have no mock drafts yet.");
  expect(read).toHaveBeenCalledWith("/mine");
});

it("names each link with the room and its state, and sends a finished one to its results", async () => {
  read.mockResolvedValue(
    answer({
      open: [room({}), room({ code: "lobby12345", name: "Later", status: "lobby", currentPickNo: null, formatName: null })],
      finished: [room({ code: "done123456", name: "Done", status: "complete", currentPickNo: null })],
    }),
  );
  await draw();
  expect(links().map((link) => [accessibleName(link), link.getAttribute("href")])).toEqual([
    ["Friday draft, Live", "/mock-draft/abcde12345"],
    ["Later, Lobby", "/mock-draft/lobby12345"],
    ["Done, Finished", "/mock-draft/done123456/results"],
  ]);
  expect(pageText()).toContain("Superflex, 12 teams. Round 4, pick 3. Last active Dec 30, 2026, 9:05 PM EST.");
  expect(pageText()).toContain("12 teams. Not started.");
  expect(pageText()).toContain("Finished Dec 30, 2026, 9:05 PM EST.");
  expect(pageText()).not.toContain("Only your latest");
});

it("says when older drafts are left out", async () => {
  read.mockResolvedValue(answer({ finished: [room({ status: "complete" })], moreFinished: true }));
  await draw();
  expect(pageText()).toContain("Only your latest finished drafts are listed.");
});

it("never calls a failed read an empty list, and tries again from the heading", async () => {
  read.mockResolvedValueOnce({ ok: false, code: "failed", message: "That did not work. Nothing changed. Try again." });
  read.mockResolvedValueOnce({ ok: false, code: "rate_limited", message: "Wait a few seconds and try again." });
  await draw();
  expect(byRole("status").textContent).toBe("Your mock drafts did not load. Check your connection and try again.");
  expect(pageText()).not.toContain("no mock drafts yet");
  await click(byRole("button", "Try again"));
  expect(byRole("status").textContent).toBe("Your mock drafts did not load. Wait a few seconds and try again.");
  expect(active()!.textContent).toBe("Your mock drafts");
  expect(read).toHaveBeenCalledTimes(2);
});

it("holds three rows while it loads", async () => {
  read.mockReturnValue(new Promise(() => {}));
  await draw();
  const held = all().filter((el) => el.nodeName === "DIV" && el.getAttribute("aria-hidden") === "true");
  expect(held).toHaveLength(1);
  expect(held[0]!.children).toHaveLength(3);
});

it("puts the room that waits for the reader first, and shows a finished grade and place", async () => {
  read.mockResolvedValue(
    answer({
      open: [room({}), room({ code: "turn123456", name: "Mine now", myTurn: true })],
      finished: [room({ code: "done123456", name: "Done", status: "complete", grade: { mark: { letter: "B-" }, rank: 5, tied: false } })],
    }),
  );
  await draw();
  expect(links().map(accessibleName)).toEqual(["Mine now, Live, Your turn", "Friday draft, Live", "Done, Finished"]);
  expect(pageText()).toContain("Grade B-");
  expect(pageText()).toContain("5th of 12 teams.");
});

it("says in words that a finished draft has no grade, and nothing when there is none to expect", async () => {
  const done = (code: string, over: object) => room({ code, name: code, status: "complete", currentPickNo: null, ...over });
  read.mockResolvedValue(answer({ finished: [done("none123456", { grade: null }), done("watch12345", {})] }));
  await draw();
  const rows = all().filter((el) => el.nodeName === "LI").map((el) => el.textContent);
  expect(rows[0]).toContain("This draft was not graded.");
  expect(rows[1]).not.toContain("grade");
});

it("names a tie, and reads the room before its grade", async () => {
  const grade = { mark: { letter: "B-" }, rank: 3, tied: true };
  read.mockResolvedValue(answer({ finished: [room({ name: "Done", status: "complete", grade })] }));
  await draw();
  expect(pageText()).toContain("Tied for 3rd of 12 teams.");
  const row = all().find((el) => el.nodeName === "LI")!.textContent;
  expect(row.indexOf("Done")).toBeGreaterThan(-1);
  expect(row.indexOf("Done")).toBeLessThan(row.indexOf("Grade "));
});

it("holds taller rows on a phone, and takes no room for the loading sentence", async () => {
  read.mockReturnValue(new Promise(() => {}));
  await draw();
  expect(byRole("status").getAttribute("class")).toBe("sr-only");
  const held = all().find((el) => el.nodeName === "DIV" && el.getAttribute("aria-hidden") === "true")!;
  expect(held.children[0]!.getAttribute("class")).toContain("h-[149px]");
  expect(held.children[0]!.getAttribute("class")).toContain("sm:h-[101px]");
});
