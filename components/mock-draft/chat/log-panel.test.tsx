import "@/app/tools/trade-calculator/characterization-dom";
import { click, mount, spoken, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Seat } from "@/lib/mock-draft/types";
import { button, player, rookiePick, taken, tags, text } from "../draft/draft-fixtures";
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
    expect(rows[0]).toContain("2.06 (18)Team 7: Player 2, ");
    expect(rows[0]).toContain("(changed) (picked by the owner)");
    expect(rows[1]).toContain("Rookie Pick 1.01");
    expect(rows[2]).toContain("Sam: Player 1, ");
    expect(rows[2]).toContain("(time ran out)");
    expect(text()).toContain("2.06 is round 2, pick 6.");
    expect(tags("ol")[0].getAttribute("role")).toBe("list");
  });

  it("opens the card from a member's name, by the seat", async () => {
    const opened: string[] = [];
    await mount(
      <CardHostProvider playerCard={() => null} memberCard={(key) => (opened.push(key), null)}>
        <LogPanel seats={seats} order="snake" entries={[]} picks={[taken(player(1), 1, 1)]} />
      </CardHostProvider>,
    );
    await click(button("Sam"));
    expect(opened).toContain("1");
  });

  it("says when there are no picks, and explains 3RR when it is on", async () => {
    await mount(<LogPanel seats={seats} order="snake_3rr" entries={[]} picks={[]} />);
    expect(text()).toContain("No picks yet.");
    expect(text()).toContain("3RR on.");
  });
});
