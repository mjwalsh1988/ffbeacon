import { fakeDocument } from "@/app/tools/trade-calculator/characterization-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byRole, click, liveTexts, mount, pageText, queryRole, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import type { CaptureProgress } from "@/lib/manager-pulse/types";

vi.mock("next/dynamic", () => ({ default: () => () => <p>THE REPORT</p> }));

import { LiveManagerReport } from "./live-manager-report";
import { REQUEST_TIMEOUT_MS } from "./use-capture-progress";

const RUNNING: CaptureProgress = {
  runId: "run-1",
  status: "capturing",
  requestedAt: "2026-09-05T12:00:00.000Z",
  leaguesTotal: 4,
  leaguesDone: 1,
  leaguesFailed: 0,
  leaguesProcessing: 1,
  queueAhead: 0,
  workerSeenAt: null,
  partialVersion: 0,
  detail: null,
};
const POLLING = { pollIntervalMs: 1000, failureBackoffMs: 1000, maxConsecutiveFailures: 2 };
const FINAL = {
  final: true,
  version: -1,
  coverage: 4,
  coverageTotal: 4,
  computedAt: "2026-09-05T12:05:00.000Z",
  report: { identity: {}, counts: {} },
};
const RELOAD = "The finished report could not be loaded. Reload this page to see it.";
const json = (body: unknown) => ({ ok: true, json: async () => body }) as unknown as Response;

/** What each route does right now. */
let progressRoute: () => Promise<Response>;
let reportRoute: (signal: AbortSignal) => Promise<Response>;
let reportCalls = 0;

beforeEach(() => {
  vi.useFakeTimers();
  reportCalls = 0;
  progressRoute = async () => json({ ...RUNNING, status: "complete", leaguesDone: 4 });
  vi.stubGlobal("fetch", (url: string, init: { signal: AbortSignal }) => {
    if (!String(url).endsWith("/report")) return progressRoute();
    reportCalls += 1;
    return reportRoute(init.signal);
  });
});
afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const show = () =>
  mount(<LiveManagerReport handle="someone" initialProgress={RUNNING} polling={POLLING} lens="all" />);

describe("loading the finished report", () => {
  it("tries again after a failed request and then shows it", async () => {
    reportRoute = async () => {
      if (reportCalls === 1) return { ok: false, status: 500 } as Response;
      if (reportCalls === 2) throw new Error("network down");
      if (reportCalls === 3) return json({ nonsense: true });
      return json(FINAL);
    };
    await show();
    await tick(3500);
    expect(reportCalls).toBe(4);
    expect(pageText()).toContain("THE REPORT");
    expect(pageText()).not.toContain(RELOAD);
  });

  /** A request nobody answers. It ends only when it is given up on. */
  const hang = (signal: AbortSignal) =>
    new Promise<Response>((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("aborted")));
    });

  it("gives up on a request that is never answered and tries again", async () => {
    // The first check, while the run is going, answers. The next one hangs.
    reportRoute = (signal) =>
      reportCalls === 2 ? hang(signal) : Promise.resolve(json(reportCalls === 1 ? {} : FINAL));
    await show();
    await tick(2000);
    expect(reportCalls).toBe(2);
    await tick(REQUEST_TIMEOUT_MS + 1000);
    expect(reportCalls).toBe(3);
    expect(pageText()).toContain("THE REPORT");
  });

  it("says the finished report is loading, not that leagues are being read, while a request hangs", async () => {
    reportRoute = hang;
    await show();
    await tick(2000);
    expect(pageText()).toContain("Loading the finished report.");
    expect(pageText()).not.toContain("Still reading leagues");
    expect(liveTexts()).toEqual(["Complete. 4 of 4 leagues read. Loading the finished report."]);
    // Given up on: nothing is loading any more.
    await tick(120_000);
    expect(pageText()).not.toContain("Loading the finished report.");
    expect(liveTexts()).toEqual([RELOAD]);
  });

  it("says the same beside a part-built report already on screen", async () => {
    reportRoute = (signal) =>
      reportCalls === 1
        ? Promise.resolve(json({ ...FINAL, final: false, version: 1, coverage: 2 }))
        : hang(signal);
    const complete = progressRoute;
    let polls = 0;
    progressRoute = async () => {
      polls += 1;
      return polls === 1 ? json({ ...RUNNING, partialVersion: 1 }) : complete();
    };
    await show();
    await tick(5000);
    expect(pageText()).toContain("Based on 2 of 4 league-seasons so far. Loading the finished report.");
    expect(pageText()).not.toContain("Updating as the rest are read.");
  });

  it("does not try again when the reader leaves during a request", async () => {
    reportRoute = hang;
    await show();
    await tick(2000);
    const calls = reportCalls;
    await unmount();
    await tick(60_000);
    expect(reportCalls).toBe(calls);
  });

  it("gives up after five more tries, says to reload, and stops claiming to read leagues", async () => {
    reportRoute = async () => ({ ok: false, status: 500 }) as Response;
    await show();
    await tick(30_000);
    // One while the run was going, one when it finished, and five more tries.
    expect(reportCalls).toBe(7);
    expect(pageText()).toContain(RELOAD);
    expect(liveTexts()).toEqual([RELOAD]);
    expect(pageText()).not.toContain("Still reading leagues");
  });
});

describe("losing the connection to the progress check", () => {
  it("offers Check again, which works and keeps the reader's place", async () => {
    reportRoute = async () =>
      json({ ...FINAL, final: false, coverage: 0, coverageTotal: 0, computedAt: null, report: null });
    const complete = progressRoute;
    progressRoute = async () => {
      throw new Error("network down");
    };
    await show();
    expect(queryRole("button", "Check again")).toBeNull();
    await tick(3000);
    expect(pageText()).toContain("Could not check for updates");
    expect(liveTexts()[0]).toContain("Could not check for updates.");
    expect(pageText()).not.toContain("Still reading leagues");

    progressRoute = async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return complete();
    };
    reportRoute = async () => json(FINAL);
    await click(byRole("button", "Check again"));
    expect(liveTexts()).toEqual(["Checking for updates."]);
    await tick(1000);
    expect(queryRole("button", "Check again")).toBeNull();
    expect(pageText()).toContain("THE REPORT");
    expect(fakeDocument.activeElement).not.toBe(fakeDocument.body);
  });
});
