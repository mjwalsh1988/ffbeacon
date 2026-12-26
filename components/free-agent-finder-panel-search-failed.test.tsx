/** The Free Agent Finder never says "No matches" for a search that failed. */
import { fakeDocument, FakeInput } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/my-beacon/sleeper-leagues/free-agent-actions", () => ({ searchFreeAgent: vi.fn() }));
vi.mock("@/components/league-open-link", () => ({ LeagueOpenLink: () => null }));
vi.mock("next/link", () => ({ default: () => null }));

const { FreeAgentFinder } = await import("./free-agent-finder-panel");

const fetchMock = vi.fn();
let root: ReturnType<typeof createRoot>;
let container: ReturnType<typeof fakeDocument.createElement>;

const type = async (text: string) => {
  const input = container.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(FakeInput.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new (await import("@/app/tools/trade-calculator/characterization-dom")).FakeEvent("input"));
  });
  await act(async () => void (await vi.advanceTimersByTimeAsync(300)));
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  root = createRoot(container as unknown as Element);
  await act(async () =>
    root.render(
      <FreeAgentFinder sleeperLeagueIds={["1"]} sleeperUserId="s" syncedLeagueCount={1} sleeperUsername={null} />,
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  vi.useRealTimers();
});

describe("the player box", () => {
  it.each([
    ["the defender check failed", { ok: true, status: 200, json: async () => ({ players: [], partial: true }) }, "Defender search is not answering right now. Try again."],
    ["the route failed", { ok: false, status: 500, json: async () => ({ error: "Search failed" }) }, "Player search is not answering right now. Try again."],
  ])("says so when %s", async (_, answer, sentence) => {
    fetchMock.mockResolvedValue(answer);
    await type("backer");
    expect(container.textContent).toContain(sentence);
    expect(container.textContent).not.toContain("No matches");
  });
});
