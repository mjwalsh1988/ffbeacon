import { fakeDocument } from "@/app/tools/trade-calculator/characterization-dom";
import { active, mount, spoken, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { boardProps, pickOf, POOL, rookie } from "../board/board-fixtures";
import { CardHostProvider } from "../card-host";
import { button, everything, LINEUP, tags, text } from "./draft-fixtures";
import { RosterPanel, type RosterPanelProps } from "./roster-panel";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

let update: (patch: Partial<RosterPanelProps>) => void;

function Harness(props: Partial<RosterPanelProps>) {
  const [patch, setPatch] = useState<Partial<RosterPanelProps>>({});
  update = (next) => setPatch((old) => ({ ...old, ...next }));
  return (
    <CardHostProvider playerCard={() => null} memberCard={() => null}>
      <RosterPanel
        variant="rail"
        lineup={LINEUP}
        picks={boardProps().picks}
        seat={1}
        teams={3}
        entries={POOL}
        {...props}
        {...patch}
      />
    </CardHostProvider>
  );
}

const rows = () => tags("li").map((li) => spoken(li));

it("shows the rail block with the count, every spot and Open for empty ones", async () => {
  await mount(<Harness />);
  expect(tags("h3")[0].textContent).toBe("Your lineup");
  expect(text()).toContain("1 of 9 starters filled");
  expect(rows()).toHaveLength(9);
  expect(rows()[0]).toContain("QB");
  expect(rows()[0]).toContain("Player 1");
  expect(rows()[1]).toBe("RBOpen");
  expect(rows().join()).toContain("flexOpen");
  expect(rows().join()).toContain("superflexOpen");
  expect(button("Player 1")).toBeTruthy();
  expect(tags("h4")).toHaveLength(0);
});

it("stamps a full lineup, with the count as the text", async () => {
  await mount(<Harness lineup={{ ...LINEUP, RB: 0, WR: 0, TE: 0, FLEX: 0, SUPER_FLEX: 0 }} />);
  expect(text()).toContain("1 of 1 starters filled");
  const stamp = everything().find((el) => el.textContent === "Lineup set" && el.nodeName === "SPAN")!;
  expect(stamp.getAttribute("aria-hidden")).toBe("true");
  await unmount();
  await mount(<Harness />);
  expect(text()).not.toContain("Lineup set");
});

it("adds Bench and Rookie picks when they have rows", async () => {
  const picks = [pickOf(1, 1, 1), pickOf(2, 6, 1), pickOf(3, 7, 1), rookie(12, 1)];
  await mount(<Harness picks={picks} />);
  expect(tags("h4").map((h) => h.textContent)).toEqual(["Bench", "Rookie picks"]);
  expect(text()).toContain("2027 Rookie Pick 1.01");
});

it("uses a Starters heading and no count under a team", async () => {
  await mount(<Harness variant="team" />);
  expect(tags("h3")).toHaveLength(0);
  expect(tags("h4")[0].textContent).toBe("Starters");
  expect(text()).not.toContain("starters filled");
});

it("keeps focus when the player with it is taken off the team", async () => {
  await mount(<Harness />);
  await act(async () => button("Player 1").focus());
  await act(async () => {
    update({ picks: [] });
    fakeDocument.activeElement = fakeDocument.body;
  });
  expect(active()).toBe(everything().find((el) => el.nodeName === "H3"));
});

it("shows the position of a flex or superflex starter, and no other", async () => {
  const rb = (n: number) => pickOf(n, n, 1, { position: "RB" } as never);
  const picks = [pickOf(4, 4, 1), pickOf(5, 5, 1), rb(1), rb(2), rb(3)];
  await mount(<Harness picks={picks} />);
  const row = (name: string) => rows().find((text) => text.includes(name));
  expect(row("Player 3")).toBe("flexPlayer 3RB (running back)BAL");
  expect(row("Player 5")).toBe("superflexPlayer 5QB (quarterback)BAL");
  expect(row("Player 4")).toBe("QBPlayer 4BAL");
});

it("draws the focus ring inside rows and links names when given", async () => {
  await mount(<Harness playerHref={() => "/players/x"} />);
  for (const li of tags("li")) expect(li.getAttribute("class")).toContain("focus-visible:-outline-offset-4");
  expect(everything().filter((el) => el.nodeName === "A")).toHaveLength(1);
});
