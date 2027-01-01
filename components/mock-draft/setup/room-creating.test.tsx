import "@/app/tools/trade-calculator/characterization-dom";
import {
  accessibleName,
  active,
  click,
  mount,
  tick,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, useState, type AnchorHTMLAttributes } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomLoading } from "../room/room-notices";
import { button, hasButton, tags, text } from "../draft/draft-fixtures";
import MockDraftError from "@/app/mock-draft/error";
import { RoomCreatingHost } from "./room-creating-host";
import {
  beginCreation,
  endCreation,
  failCreation,
  hasFreshCreationNote,
  LONG_AFTER_MS,
  noteCreationStarted,
  NOTE_FRESH_MS,
  reachStep,
  readCreation,
  ROOM_LOADING_HEADING,
  SHOW_AFTER_MS,
  SLOW_AFTER_MS,
} from "./room-creation";

const said: string[] = [];
const dropped: string[][] = [];
const announcer = {
  polite: (line: string) => said.push(line),
  now: (line: string) => said.push(line),
  drop: (kinds: string[]) => dropped.push(kinds),
};
vi.mock("../room-announcer", () => ({
  useRoomAnnouncer: () => announcer,
  RoomAnnouncerProvider: ({ children }: { children: unknown }) => children,
}));
let path = "/mock-draft/new";
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => createElement("a", props),
}));

/** The test page has no observer of its own, so changes are reported by hand. */
const watchers = new Set<() => void>();
class Watcher {
  constructor(private readonly look: () => void) {}
  observe() {
    watchers.add(this.look);
  }
  disconnect() {
    watchers.delete(this.look);
  }
}

const notes = new Map<string, string>();
const storage = {
  getItem: (key: string) => notes.get(key) ?? null,
  setItem: (key: string, value: string) => void notes.set(key, value),
  removeItem: (key: string) => void notes.delete(key),
};

const wait = async (ms: number) => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
};
const run = async (change: () => void) => {
  await act(async () => change());
};
const page = (heading = "Start a mock draft") => (
  <RoomCreatingHost>
    <main id="main">
      <h1>{heading}</h1>
      <form aria-label="Start a mock draft">
        <input type="text" defaultValue="Ours" aria-label="Room name" />
      </form>
    </main>
  </RoomCreatingHost>
);
/** Mounted once, so a move to the room keeps the same layout, as in the app. */
let show: (next: { heading: string }) => void;
function Site() {
  const [at, set] = useState({ heading: "Start a mock draft" });
  show = set;
  return page(at.heading);
}
const moveTo = async (to: string, heading: string) => {
  await act(async () => {
    path = to;
    show({ heading });
  });
  await act(async () => watchers.forEach((look) => look()));
  await tick();
};
const bar = () => tags("div").find((el) => el.getAttribute("role") === "progressbar")!;
/** The h1s a screen reader can reach: nothing inside a hidden box counts. */
const headings = () =>
  tags("h1").filter((el) => {
    for (let node: unknown = el; node; node = (node as { parentNode?: unknown }).parentNode) {
      if ((node as { hasAttribute?: (n: string) => boolean }).hasAttribute?.("hidden")) return false;
    }
    return true;
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("MutationObserver", Watcher);
  path = "/mock-draft/new";
  said.length = 0;
  dropped.length = 0;
  notes.clear();
  vi.stubGlobal("sessionStorage", storage);
  (window as unknown as { sessionStorage: unknown }).sessionStorage = storage;
});
afterEach(async () => {
  await unmount();
  endCreation();
  watchers.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("room loading page", () => {
  it("does not appear for a quick room", async () => {
    await mount(<Site />);
    let which = 0;
    await run(() => (which = beginCreation(false)));
    await wait(SHOW_AFTER_MS - 100);
    expect(headings().map((el) => el.textContent)).toEqual(["Start a mock draft"]);
    await run(() => endCreation(which));
    await wait(1000);
    expect(text()).not.toContain("Building your mock draft room");
  });

  it("shows real steps, focuses its one heading and says each step once", async () => {
    await mount(<Site />);
    let which = 0;
    await run(() => (which = beginCreation(false)));
    await wait(SHOW_AFTER_MS);
    await tick();
    expect(headings().map((el) => el.textContent)).toEqual(["Building your mock draft room"]);
    expect(active()).toBe(headings()[0]);
    expect(accessibleName(bar())).toBe("Building your room");
    expect(["aria-valuemin", "aria-valuemax", "aria-valuenow"].map((n) => bar().getAttribute(n))).toEqual(["0", "3", "0"]);
    expect(bar().getAttribute("aria-valuetext")).toBe("Step 1 of 3: Creating your room and its teams");
    // Time alone never moves the bar.
    await wait(5000);
    expect(bar().getAttribute("aria-valuenow")).toBe("0");
    await run(() => reachStep(which, "open", "abc"));
    expect(bar().getAttribute("aria-valuenow")).toBe("1");
    expect(said).toEqual([
      "Step 1 of 3: Creating your room and its teams",
      "Step 2 of 3: Opening your room",
    ]);
  });

  it("counts saving the list order only when there is one to save", async () => {
    await mount(<Site />);
    await run(() => beginCreation(true));
    await wait(SHOW_AFTER_MS);
    expect(bar().getAttribute("aria-valuemax")).toBe("4");
    expect(text()).toContain("Saving your list order");
  });

  it("waits out the room's own loading heading, then focuses the lobby heading", async () => {
    await mount(<Site />);
    let which = 0;
    await run(() => (which = beginCreation(false)));
    await wait(SHOW_AFTER_MS);
    await run(() => reachStep(which, "open", "abc"));
    await moveTo("/mock-draft/abc", ROOM_LOADING_HEADING);
    expect(headings().map((el) => el.textContent)).toEqual(["Building your mock draft room"]);
    expect(bar().getAttribute("aria-valuetext")).toBe("Step 3 of 3: Loading the lobby");
    await moveTo("/mock-draft/abc", "Ours");
    expect(headings().map((el) => el.textContent)).toEqual(["Ours"]);
    expect(active()).toBe(headings()[0]);
    expect(readCreation().phase).toBe("idle");
  });

  it("ends when the reader goes somewhere else", async () => {
    await mount(<Site />);
    await run(() => beginCreation(false));
    await wait(SHOW_AFTER_MS);
    await moveTo("/mock-draft/other", "Other");
    expect(headings().map((el) => el.textContent)).toEqual(["Other"]);
    expect(readCreation().phase).toBe("idle");
  });

  it("matches the heading the room page really shows while it loads", async () => {
    await mount(<RoomLoading />);
    expect(tags("h1")[0]!.textContent).toBe(ROOM_LOADING_HEADING);
  });

  it("says what failed, focuses that heading and sends the same form again", async () => {
    await mount(<Site />);
    const requestSubmit = vi.fn();
    Object.assign(tags("form")[0]!, { requestSubmit });
    let which = 0;
    await run(() => (which = beginCreation(false)));
    await wait(SHOW_AFTER_MS);
    await run(() => failCreation(which, { kind: "refused", code: "failed", message: "Something went wrong on our side." }));
    await tick();
    expect(headings().map((el) => el.textContent)).toEqual(["Your room was not created"]);
    expect(active()).toBe(headings()[0]);
    // Focus reads the heading, so the spoken line does not repeat it.
    expect(said.at(-1)).toBe("Something went wrong on our side. Your choices are still here.");
    await click(button("Try again"));
    expect(requestSubmit).toHaveBeenCalledOnce();
    // The form stayed on the page, with what was typed.
    expect((tags("input")[0] as unknown as { value: string }).value).toBe("Ours");
    await run(() => beginCreation(false));
    expect(headings().map((el) => el.textContent)).toEqual(["Building your mock draft room"]);
  });

  const refused = async (code: string, quick = false) => {
    await mount(<Site />);
    let which = 0;
    await run(() => (which = beginCreation(false)));
    if (!quick) await wait(SHOW_AFTER_MS);
    await run(() => failCreation(which, { kind: "refused", code, message: "Why it failed." }));
    await tick();
  };

  it.each(["failed", "session_unchecked", "rate_limited"])("offers to try again after %s", async (code) => {
    await refused(code);
    expect(hasButton("Try again")).toBe(true);
  });

  it.each(["suspended", "room_closed", "invalid_input", "too_many_rooms", "bad_origin", "create_limit"])(
    "only offers the way back after %s",
    async (code) => {
      await refused(code);
      expect(hasButton("Try again")).toBe(false);
      await click(button("Back to your choices"));
      expect(headings().map((el) => el.textContent)).toEqual(["Start a mock draft"]);
      expect(active()).toBe(headings()[0]);
    },
  );

  it("sends a signed out reader to sign in, even after a quick answer", async () => {
    await refused("signed_out", true);
    expect(headings().map((el) => el.textContent)).toEqual(["Your room was not created"]);
    expect(hasButton("Try again")).toBe(false);
    const link = tags("a").find((el) => el.textContent === "Sign in")!;
    expect(link.getAttribute("href")).toBe("/login?next=/mock-draft/new");
  });

  it("drops an older step that is still waiting to be spoken", async () => {
    await mount(<Site />);
    let which = 0;
    await run(() => (which = beginCreation(false)));
    await wait(SHOW_AFTER_MS);
    await run(() => reachStep(which, "open", "abc"));
    expect(dropped).toEqual([["notice"], ["notice"]]);
  });

  it("never flashes up when the room page is there first", async () => {
    expect(SHOW_AFTER_MS).toBe(1000);
    await mount(<Site />);
    noteCreationStarted();
    let which = 0;
    await run(() => (which = beginCreation(false)));
    await wait(500);
    await run(() => reachStep(which, "open", "abc"));
    await moveTo("/mock-draft/abc", ROOM_LOADING_HEADING);
    await wait(SHOW_AFTER_MS);
    expect(headings().map((el) => el.textContent)).toEqual([ROOM_LOADING_HEADING]);
    expect(readCreation().phase).toBe("idle");
    expect(hasFreshCreationNote()).toBe(false);
  });

  it("keeps the note of a room asked for until its lobby, and only for a while", async () => {
    await mount(<Site />);
    noteCreationStarted();
    let which = 0;
    await run(() => (which = beginCreation(false)));
    await wait(SHOW_AFTER_MS);
    await run(() => reachStep(which, "open", "abc"));
    await moveTo("/mock-draft/abc", ROOM_LOADING_HEADING);
    expect(hasFreshCreationNote()).toBe(true);
    await moveTo("/mock-draft/abc", "Ours");
    expect(hasFreshCreationNote()).toBe(false);
    noteCreationStarted();
    await wait(NOTE_FRESH_MS);
    expect(hasFreshCreationNote()).toBe(false);
  });

  it("never marks a list order that was not saved as done", async () => {
    await mount(<Site />);
    let which = 0;
    await run(() => (which = beginCreation(true)));
    await wait(SHOW_AFTER_MS);
    await run(() => reachStep(which, "open", "abc", true));
    const row = tags("li").find((el) => el.textContent.startsWith("Saving your list order"))!;
    expect(row.textContent).toBe("Saving your list order Not saved");
    expect((bar().childNodes[1] as unknown as { childNodes: unknown[] }).childNodes).toHaveLength(0);
    await wait(SLOW_AFTER_MS);
    const link = tags("a").find((el) => el.textContent === "Open your room")!;
    expect(link.getAttribute("href")).toBe("/mock-draft/abc?order=failed");
  });

  it("marks the current step by its border and fills none of it", async () => {
    await mount(<Site />);
    await run(() => beginCreation(false));
    await wait(SHOW_AFTER_MS);
    const current = bar().childNodes[0] as unknown as { childNodes: unknown[]; getAttribute(n: string): string };
    expect(current.childNodes).toHaveLength(0);
    expect(current.getAttribute("class")).toContain("border-accent");
  });

  it("says once that a long wait is still being worked on", async () => {
    const LONG = "This is taking longer than usual. We are still working on it.";
    await mount(<Site />);
    let which = 0;
    await run(() => (which = beginCreation(false)));
    await wait(SHOW_AFTER_MS);
    await wait(LONG_AFTER_MS - 100);
    expect(text()).not.toContain(LONG);
    await wait(100);
    expect(text()).toContain(LONG);
    expect(bar().getAttribute("aria-valuenow")).toBe("0");
    await run(() => reachStep(which, "open", "abc"));
    await wait(LONG_AFTER_MS);
    expect(said.filter((line) => line === LONG)).toHaveLength(1);
  });

  it("focuses the heading of a room page that errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("reportError", () => {});
    await mount(<MockDraftError error={new Error("boom")} reset={() => {}} />);
    expect(active()).toBe(tags("h1")[0]);
  });

  it("offers the made room when it is slow to open", async () => {
    await mount(<Site />);
    let which = 0;
    await run(() => (which = beginCreation(false)));
    await run(() => reachStep(which, "open", "abc"));
    await wait(SLOW_AFTER_MS);
    expect(tags("a").find((el) => el.textContent === "Open your room")!.getAttribute("href")).toBe("/mock-draft/abc");
    expect(hasButton("Try again")).toBe(false);
  });

  it("leaves a quick failure to the form, and ignores an older try", async () => {
    await mount(<Site />);
    let first = 0;
    await run(() => (first = beginCreation(false)));
    await run(() => failCreation(first, { kind: "refused", message: "No." }));
    expect(readCreation().phase).toBe("idle");
    await run(() => beginCreation(false));
    await run(() => reachStep(first, "open", "old"));
    expect(readCreation().step).toBe("create");
  });
});
