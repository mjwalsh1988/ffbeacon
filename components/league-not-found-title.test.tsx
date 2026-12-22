import { afterEach, describe, expect, it, vi } from "vitest";

// No DOM in this suite: the effect runs at once against a stand-in document.
let cleanup: (() => void) | void;
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useEffect: (effect: () => void | (() => void)) => {
    cleanup = effect();
  },
}));

import { LeagueNotFoundTitle } from "./league-not-found-title";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LeagueNotFoundTitle", () => {
  it("titles the tab after the not-found body and holds it against a later title", () => {
    const page = { title: "Lineups | FF Beacon", head: {} };
    let changed: () => void = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal("document", page);
    vi.stubGlobal(
      "MutationObserver",
      class {
        constructor(callback: () => void) {
          changed = callback;
        }
        observe() {}
        disconnect = disconnect;
      },
    );

    expect(LeagueNotFoundTitle()).toBeNull();
    expect(page.title).toBe("League not found | FF Beacon");

    page.title = "Transactions | FF Beacon";
    changed();
    expect(page.title).toBe("League not found | FF Beacon");

    cleanup?.();
    expect(disconnect).toHaveBeenCalled();
  });
});
