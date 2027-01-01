import "@/app/tools/trade-calculator/characterization-dom";
import { mount, spoken, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Seat } from "@/lib/mock-draft/types";
import { player, rookiePick, taken, tags, text } from "../draft/draft-fixtures";
import { CardHostProvider } from "../card-host";
import { LogPanel } from "./log-panel";

vi.mock("next/link", () => ({
  default: ({ children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...rest}>{children}</a>
  ),
}));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const seats: Seat[] = Array.from({ length: 12 }, (_, i) => ({
  seat: i + 1,
  occupant: i === 0 ? "member" : "computer",
  displayName: i === 0 ? "Sam" : null,
  teamName: null,
  badge: null,
  cpuPlan: null,
  resolvedCpuPlan: null,
  autopick: false,
  lastSeenAt: null,
}));

describe("LogPanel", () => {
  it("lists picks newest first with how each was made", async () => {
    await mount(
      <LogPanel
        seats={seats}
        order="snake"
        entries={[]}
        picks={[
          { ...taken(player(1), 1, 1), madeBy: "timer" },
          { ...taken(player(2), 18, 7), madeBy: "owner", changed: true },
          { ...taken(rookiePick(1), 2, 2), madeBy: "computer" },
        ]}
      />,
    );
    const rows = tags("li").map((li) => spoken(li));
    expect(rows[0]).toMatch(/^2\.06 \(18\)Player 2 .*Team 7, /);
    expect(rows[0]).toContain("(changed) (picked by the owner)");
    expect(rows[1]).toContain("Rookie Pick 1.01");
    expect(rows[2]).toMatch(/Player 1 .*Sam, /);
    expect(rows[2]).toContain("(time ran out)");
    expect(text()).toContain("2.06 is round 2, pick 6.");
    expect(tags("ol")[0].getAttribute("role")).toBe("list");
  });

  it("heads each round once, as a list of its own", async () => {
    await mount(
      <LogPanel
        seats={seats}
        order="snake"
        entries={[]}
        picks={[taken(player(1), 1, 1), taken(player(2), 13, 12), taken(player(3), 14, 11)]}
      />,
    );
    expect(tags("ol").map((ol) => ol.getAttribute("aria-label"))).toEqual([
      "Round 2 picks, newest first",
      "Round 1 picks, newest first",
    ]);
    const heads = tags("p").filter((p) => /^Round \d$/.test(p.textContent));
    expect(heads.map((p) => p.textContent)).toEqual(["Round 2", "Round 1"]);
    // The list's name says it, so the line in view is not heard too.
    expect(heads.every((p) => p.getAttribute("aria-hidden") === "true")).toBe(true);
  });

  it("marks the reader's own picks in words and with an edge", async () => {
    await mount(
      <LogPanel
        seats={seats}
        order="snake"
        entries={[]}
        mySeat={1}
        picks={[taken(player(1), 1, 1), taken(player(2), 2, 2)]}
      />,
    );
    const [theirs, mine] = tags("li");
    expect(spoken(mine)).toContain("Sam (You)");
    expect(mine.getAttribute("class")).toContain("border-l-violet-ink");
    expect(spoken(theirs)).not.toContain("(You)");
    // No left border at all on the others: forced colors would draw a clear one.
    expect(theirs.getAttribute("class")).not.toContain("border-l");
    expect(theirs.getAttribute("class")).toContain("pl-3");
  });

  it("has a member's name and badge as text, and the player as the row's only button", async () => {
    const badged = seats.map((seat, i) =>
      i === 0 ? { ...seat, badge: { label: "Admin", style: "tag_violet" as const } } : seat,
    );
    await mount(
      <CardHostProvider playerCard={() => null} memberCard={() => null}>
        <LogPanel seats={badged} order="snake" entries={[]} picks={[taken(player(1), 1, 1)]} />
      </CardHostProvider>,
    );
    const [row] = tags("li");
    expect(spoken(row)).toContain("Sam, Admin");
    expect(row.all().filter((el) => el.nodeName === "BUTTON").map((el) => el.textContent)).toEqual([
      "Player 1",
    ]);
    const line = row.all().filter((el) => el.nodeName === "P")[1];
    expect(line.getAttribute("class")).toContain("pointer-events-none -mt-5");
  });

  it("keeps the tag beside a name that wraps, and puts the mark under the words when narrow", async () => {
    await mount(
      <CardHostProvider playerCard={() => null} memberCard={() => null}>
        <LogPanel
          seats={seats}
          order="snake"
          entries={[]}
          picks={[taken(player(1), 2, 2), taken(player(2), 3, 3)]}
          marks={new Map([[2, { kind: "steal", places: 14 }]])}
        />
      </CardHostProvider>,
    );
    const [plain, marked] = tags("li");
    const name = marked.all().find((el) => el.nodeName === "BUTTON")!;
    expect(name.getAttribute("class")).toContain("min-w-0");
    expect(name.getAttribute("class")).toContain("break-words");
    expect((name.parentNode as unknown as typeof marked).getAttribute("class")).not.toContain("flex-wrap");
    const cells = (row: typeof marked) => row.childNodes.length;
    expect(cells(marked)).toBe(cells(plain) + 1);
    const mark = marked.childNodes[marked.childNodes.length - 1] as unknown as typeof marked;
    expect(mark.getAttribute("class")).toContain("col-start-3 row-start-2");
    expect(mark.getAttribute("class")).toContain("lg:col-start-3 lg:row-start-2");
    expect(marked.getAttribute("class")).toContain("grid-cols-[64px_32px_minmax(0,1fr)] ");
  });

  it.each([
    ["holds a reader's place where the browser cannot", false, -30, 360],
    ["leaves it to a browser that can", true, -30, 300],
    ["lets a reader at the newest pick see the next one", false, 0, 300],
  ])("%s", async (_, anchors, firstTop, after) => {
    vi.stubGlobal("CSS", { supports: () => anchors });
    const draw = (picks: ReturnType<typeof taken>[]) => (
      <div data-scroller="true">
        <LogPanel seats={seats} order="snake" entries={[]} picks={picks} />
      </div>
    );
    let set: (picks: ReturnType<typeof taken>[]) => void = () => {};
    const first = [taken(player(1), 1, 1), taken(player(2), 2, 2)];
    function Log() {
      const [picks, setPicks] = useState(first);
      set = setPicks;
      return draw(picks);
    }
    await mount(<Log />);
    const scroller = tags("div").find((el) => el.getAttribute("data-scroller"))!;
    Object.assign(scroller, { scrollTop: 300, getBoundingClientRect: () => ({ top: 0, bottom: 400 }) });
    // Each row is 60 px, and a row that goes in above one moves it down.
    for (const row of tags("li")) {
      Object.assign(row, {
        getBoundingClientRect: () => {
          const top = firstTop + tags("li").indexOf(row) * 60;
          return { top, bottom: top + 60 };
        },
      });
    }
    await act(async () => set([...first, taken(player(3), 3, 3)]));
    expect((scroller as unknown as { scrollTop: number }).scrollTop).toBe(after);
    vi.unstubAllGlobals();
  });

  it("says when there are no picks, and explains 3RR when it is on", async () => {
    await mount(<LogPanel seats={seats} order="snake_3rr" entries={[]} picks={[]} />);
    expect(text()).toContain("No picks yet. Each pick shows here as it is made.");
    expect(text()).toContain("3RR on.");
  });
});
