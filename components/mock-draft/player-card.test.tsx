import {
  button,
  buttonNames,
  everything,
  heard,
  mount,
  settle,
  tags,
  text,
} from "./room/room-test-dom";
import "./draft/draft-fixtures";
import { active, click, fire, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlayerEntry } from "@/lib/mock-draft/types";
import { player } from "./draft/draft-fixtures";
import { PlayerCard, type PlayerCardData, type PlayerCardProps } from "./player-card";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const data: PlayerCardData = {
  slug: "lamar-jackson",
  seasonNumber: 9,
  projectedWeeks: 41,
  pastSeasons: [
    { season: 2024, games: 0, points: null, pointsPerGame: null, finish: null },
    { season: 2025, games: 13, points: 300, pointsPerGame: 23.1, finish: 6 },
  ],
};

const onDraft = vi.fn();
const onDrafted = vi.fn();
const onClose = vi.fn();
const onRetry = vi.fn();
const pickedForMe = vi.fn((pickNo: number) => pickNo < 0);
const pickWasRead = vi.fn((entryId: string) => entryId === "");
let update: (patch: Partial<PlayerCardProps>) => void;

function Harness(props: Partial<PlayerCardProps>) {
  const [patch, setPatch] = useState<Partial<PlayerCardProps>>({});
  update = (next) => setPatch((old) => ({ ...old, ...next }));
  return (
    <PlayerCard
      entry={player(1, { name: "Lamar Jackson" })}
      load={{ status: "ready", data }}
      onRetry={onRetry}
      onClose={onClose}
      turn={{ kind: "mine" }}
      drafted={null}
      pickNo={19}
      pickedForMe={pickedForMe}
      pickWasRead={pickWasRead}
      sourceName="FF Beacon"
      formatName="Superflex"
      teams={12}
      draftingEntryId={null}
      askBeforeDraft
      onDraft={onDraft}
      onDrafted={onDrafted}
      queued={false}
      canQueue
      onToggleQueue={() => {}}
      {...props}
      {...patch}
    />
  );
}

async function show(props: Partial<PlayerCardProps> = {}) {
  await mount(<Harness {...props} />);
  await settle();
}

const change = async (patch: Partial<PlayerCardProps>) => {
  await act(async () => update(patch));
  await settle();
};

const entry = (over: Partial<PlayerEntry>) => player(1, { name: "Lamar Jackson", ...over });

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("what waiting risks", () => {
  it("is said over the Draft button on the reader's own turn, and never for a drafted player", async () => {
    await show({ gone: "likely" });
    expect(text()).toContain("If you wait, Lamar Jackson is likely gone.");
    await change({ gone: "maybe" });
    expect(text()).toContain("If you wait, Lamar Jackson could go.");
    await change({ gone: "safe" });
    expect(text()).not.toContain("If you wait");
    await change({ gone: "likely", turn: { kind: "waiting", onClock: "Team 7" } });
    expect(text()).not.toContain("If you wait");
    await change({ turn: { kind: "mine" }, drafted: { teamName: "Team 2", pickNo: 18 } });
    expect(text()).not.toContain("If you wait");
  });
});

describe("PlayerCard", () => {
  it("shows the figures, seasons, market and profile link", async () => {
    await show();
    expect(buttonNames()).toEqual(
      expect.arrayContaining(["Close Lamar Jackson", "Draft Lamar Jackson", "Add Lamar Jackson to queue"]),
    );
    const all = text();
    for (const words of [
      "Age 29, season 9",
      "2026 finish",
      "of 41 projected weeks",
      "Did not play",
      "QB6",
      "Dynasty market",
      "No ADP",
      "Full profile of Lamar Jackson, opens in a new tab",
    ]) {
      expect(all).toContain(words);
    }
  });

  it("draws the season line and the past seasons, each with its table", async () => {
    const plain = entry({});
    await show({ entry: { ...plain, stats: { ...plain.stats!, season: 2026, weekly: [3, -1, "out", 4] } } });
    const charts = everything().flatMap((el) =>
      el.getAttribute("role") === "img" ? [el.getAttribute("aria-label") ?? ""] : [],
    );
    expect(charts).toContain("Week by week line. Best was week 4, 4.0 over. Worst was week 2, 1.0 under.");
    expect(text()).toContain("2026: beat his projection in 2 of 4 games.");
    expect(charts.some((words) => words.startsWith("Points per game by season. "))).toBe(true);
    expect(tags("table").length).toBeGreaterThanOrEqual(2);
  });

  it("says nulls in words", async () => {
    await show({
      entry: entry({ isRookie: true, value: null, stats: null, ageDecimal: null }),
      load: { status: "ready", data: { ...data, pastSeasons: [], slug: null } },
    });
    const all = text();
    expect(all).toContain("Rookie");
    expect(all).toContain("No NFL seasons yet.");
    expect(all).toContain("No market value");
    expect(all).not.toContain("of 41 projected weeks");
    expect(all).not.toContain("Full profile");
  });

  it("closes on Escape", async () => {
    await show();
    await fire(button("Close Lamar Jackson"), "keydown", { key: "Escape" });
    await settle();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("loads, fails, retries and keeps focus", async () => {
    await show({ load: { status: "loading" } });
    expect(text()).toContain("Loading his numbers");
    expect(everything().filter((el) => el.getAttribute("data-card-blocks") !== null)).toHaveLength(1);
    expect(buttonNames()).not.toContain("Try again");
    expect(heard()).toBe("");

    await change({ load: { status: "failed" } });
    await tick(1200);
    expect(heard()).toContain("His numbers did not load.");
    const retry = button("Try again");
    await act(async () => retry.focus());
    await click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);

    await change({ load: { status: "loading" } });
    await tick(1200);
    expect(heard()).toContain("Loading his numbers");
    expect(active()).toBe(retry);
    expect(retry.getAttribute("aria-disabled")).toBe("true");

    await change({ load: { status: "failed" } });
    await tick(1200);
    expect(heard()).toContain("His numbers did not load.");

    await change({ load: { status: "ready", data } });
    expect(active()?.nodeName).toBe("H2");
  });

  it("confirms, drafts, then closes", async () => {
    await show();
    await click(button("Draft Lamar Jackson"));
    await settle();
    expect(onDraft).not.toHaveBeenCalled();
    await click(button("Draft"));
    await settle();
    expect(onDraft).toHaveBeenCalledWith("p:1");
    expect(onDrafted).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("stays open when the pick is refused", async () => {
    onDraft.mockResolvedValueOnce(false);
    await show({ askBeforeDraft: false });
    await click(button("Draft Lamar Jackson"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("only speaks the reason off turn", async () => {
    await show({ turn: { kind: "waiting", onClock: "Team 4" } });
    const draft = button("Draft Lamar Jackson");
    expect(draft.getAttribute("aria-disabled")).toBe("true");
    await click(draft);
    await tick(1200);
    expect(onDraft).not.toHaveBeenCalled();
    expect(heard()).toContain("Team 4 is picking now.");
  });

  it("answers in words when pressed while another pick is sending", async () => {
    await show({ draftingEntryId: "p:9" });
    await click(button("Draft Lamar Jackson"));
    await tick(1200);
    expect(heard()).toBe("Still sending your pick.");
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("hands focus to the name when he is drafted", async () => {
    await show();
    await act(async () => button("Draft Lamar Jackson").focus());
    await act(async () => (document.body as HTMLElement).focus());
    await change({ drafted: { teamName: "Team 7", pickNo: 18 } });
    expect(text()).toContain("Drafted by Team 7, pick 18.");
    expect(buttonNames()).not.toContain("Draft Lamar Jackson");
    expect(active()?.nodeName).toBe("H2");
  });

  it("draws no actions for a watcher", async () => {
    await show({ turn: { kind: "watching" } });
    expect(buttonNames()).not.toContain("Draft Lamar Jackson");
    expect(tags("table").length).toBeGreaterThan(0);
    expect(everything().some((el) => el.getAttribute("role") === "dialog")).toBe(true);
  });
});

const openConfirm = async (word = "Draft") => {
  await click(button(`${word} Lamar Jackson`));
  await settle();
};

/** Presses the confirm button without waiting for the dialog's exit. */
const confirmWord = (word: string) => click(button(word));

const dialogs = () => everything().filter((el) => el.getAttribute("role") === "dialog");

const spokenAfter = async () => {
  await tick(1500);
  return heard();
};

const acting = (teamName: string) => ({ kind: "acting" as const, teamName, automatic: false });

describe("PlayerCard confirm step", () => {
  it("does not give him to the next team", async () => {
    await show({ turn: acting("Team 4") });
    await openConfirm("Choose");
    await change({ turn: acting("Team 5"), pickNo: 20 });
    expect(dialogs()).toHaveLength(1);
    expect(await spokenAfter()).toContain("That pick did not go through. Try again.");
    expect(text()).toContain("That pick did not go through. Try again.");
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("does not send when the turn ends during the dialog's exit", async () => {
    await show();
    await openConfirm();
    await confirmWord("Draft");
    await change({ turn: { kind: "waiting", onClock: "Team 4" }, pickNo: 20 });
    expect(onDraft).not.toHaveBeenCalled();
    expect(await spokenAfter()).toContain("Team 4 is picking now.");
  });

  it("sends once for a double press", async () => {
    await show();
    await openConfirm();
    const confirm = button("Draft");
    await click(confirm);
    await click(confirm);
    await settle();
    expect(onDraft).toHaveBeenCalledTimes(1);
  });

  it("says he was taken", async () => {
    await show();
    await openConfirm();
    await change({ drafted: { teamName: "Team 7", pickNo: 19 }, pickNo: 20 });
    expect(await spokenAfter()).toContain("Lamar Jackson was just taken. Pick someone else.");
    expect(onDraft).not.toHaveBeenCalled();
  });

  it.each([
    ["a watcher", { turn: { kind: "watching" as const }, pickNo: 20 }],
    ["a finished draft", { turn: { kind: "finished" as const }, pickNo: null }],
  ])("says nothing for %s", async (_, patch) => {
    await show();
    await openConfirm();
    await change(patch);
    expect(await spokenAfter()).toBe("");
  });

  it("says nothing when the pick was made for the reader", async () => {
    pickedForMe.mockImplementation((pickNo) => pickNo === 19);
    await show();
    await openConfirm();
    await change({ turn: { kind: "waiting", onClock: "Team 4" }, pickNo: 20 });
    expect(await spokenAfter()).toBe("");
    pickedForMe.mockImplementation((pickNo) => pickNo < 0);
  });

  it("closes only the confirm step on Escape", async () => {
    await show();
    await openConfirm();
    await fire(button("Draft"), "keydown", { key: "Escape" });
    await settle();
    expect(dialogs()).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("PlayerCard after a pick", () => {
  it("speaks and draws a pick that fails with an error", async () => {
    onDraft.mockRejectedValueOnce(new Error("offline"));
    await show({ askBeforeDraft: false });
    await click(button("Draft Lamar Jackson"));
    expect(await spokenAfter()).toContain("That pick did not go through. Try again.");
    expect(text()).toContain("That pick did not go through. Try again.");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("leaves other cards alone when a pick resolves after it closed", async () => {
    let finish: (done: boolean) => void = () => {};
    onDraft.mockReturnValueOnce(new Promise<boolean>((resolve) => (finish = resolve)));
    await show({ askBeforeDraft: false });
    await click(button("Draft Lamar Jackson"));
    await unmount();
    await act(async () => finish(true));
    expect(onClose).not.toHaveBeenCalled();
    expect(onDrafted).not.toHaveBeenCalled();
  });

  it.each([
    [false, "Lamar Jackson was just drafted."],
    [true, ""],
  ])("explains a focus move, pick line read: %s", async (read, line) => {
    pickWasRead.mockImplementation(() => read);
    await show();
    const draft = button("Draft Lamar Jackson");
    // The fake DOM keeps a removed button focused, as the row's own handover sees it.
    await act(async () => draft.focus());
    await change({ drafted: { teamName: "Team 7", pickNo: 18 } });
    expect(await spokenAfter()).toBe(line);
    pickWasRead.mockImplementation((entryId) => entryId === "");
  });
});

describe("PlayerCard words", () => {
  const injured = {
    status: "Questionable",
    bodyPart: "Knee",
    startedOn: null,
    level: 3 as const,
    missedBySeason: null,
    seasonsMissed: 2,
    limitedHistory: false,
  };

  it("draws the flag and the Injuries section from one value", async () => {
    await show({ entry: entry({ injury: injured }) });
    expect(text()).toContain("High risk");
    expect(text()).not.toContain("Not available");
    await unmount();
    await show({ entry: entry({}) });
    expect(text()).toContain("None reported");
  });

  it("names the source and the format", async () => {
    await show({ sourceName: "Market", formatName: "1QB" });
    expect(text()).toContain("Market value");
    expect(text()).toContain("For 1QB.");
    expect(text()).toContain("Points use 1QB scoring.");
  });

  it("speaks of him, not of a list", async () => {
    await show();
    expect(text()).toContain("Your turn. You can draft him now.");
    await change({ turn: acting("Team 4") });
    expect(text()).toContain("Picking for Team 4. You can choose him now.");
    expect(text()).not.toContain("on this list");
  });

  it("explains PPG, sorts seasons and clears the sticky row", async () => {
    await show({
      load: { status: "ready", data: { ...data, pastSeasons: [...data.pastSeasons].reverse() } },
    });
    const [table] = tags("table");
    const note = everything().find((el) => el.id === table.getAttribute("aria-describedby"));
    expect(note?.textContent).toBe("PPG is points per game.");
    const rows = tags("th").filter((el) => el.getAttribute("scope") === "row");
    expect(rows.map((el) => el.textContent)).toEqual(["2024", "2025"]);
    const classes = everything().map((el) => el.getAttribute("class") ?? "");
    expect(classes.some((value) => value.includes("scroll-mb-48"))).toBe(true);
  });

  it("does not refer to weeks it did not count", async () => {
    await show({ load: { status: "ready", data: { ...data, projectedWeeks: null } } });
    expect(text()).toContain("How often he met or beat his projected points.");
    expect(text()).not.toContain("in those weeks");
  });

  it("keeps the retry button's focus through a window switch", async () => {
    await show({ load: { status: "failed" } });
    const retry = button("Try again");
    await act(async () => retry.focus());
    await fire(retry, "focusout", { relatedTarget: null });
    await change({ load: { status: "ready", data } });
    expect(active()?.nodeName).toBe("H2");
  });
});
