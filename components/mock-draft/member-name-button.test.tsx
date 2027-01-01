import { buttons, mount, tags, text } from "./room/room-test-dom";
import { accessibleName, click, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CardHostProvider } from "./card-host";
import { MemberNameButton } from "./member-name-button";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const badge = { label: "Admin", style: "tag_violet" } as const;

const host = (element: React.ReactNode, memberCard = vi.fn(() => null)) => (
  <CardHostProvider playerCard={() => null} memberCard={memberCard}>
    {element}
  </CardHostProvider>
);

describe("MemberNameButton", () => {
  it("opens the member card by key, named by the name and role", async () => {
    const card = vi.fn(() => null);
    await mount(host(<MemberNameButton memberKey="8" name="Michael" badge={badge} />, card));
    const [button] = buttons();
    expect(accessibleName(button)).toBe("Michael, Admin");
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("class")).toContain("min-w-11");
    await click(button);
    expect(card).toHaveBeenCalledWith("8", expect.any(Function));
  });

  it("is plain text for a computer team or with no card host", async () => {
    await mount(host(<MemberNameButton memberKey={null} name="Team 3" badge={null} />));
    expect(tags("button")).toHaveLength(0);
    await unmount();
    await mount(<MemberNameButton memberKey="8" name="Michael" badge={null} />);
    expect(tags("button")).toHaveLength(0);
    expect(text()).toContain("Michael");
  });
});
