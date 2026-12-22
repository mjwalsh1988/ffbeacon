import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

import type { AttentionItem } from "@/lib/cockpit/attention";
import { AttentionList } from "./attention-list";

function linkItem(id: string): AttentionItem {
  return {
    kind: "draft-live",
    sleeperLeagueId: id,
    leagueName: `League ${id}`,
    sentence: "The draft is live.",
    detail: "Sleeper lists this league as drafting now.",
    href: `/leagues/${id}/draft`,
    actionLabel: "Open the draft room",
  };
}

const unchecked: AttentionItem = {
  kind: "unchecked",
  sleeperLeagueId: "9",
  leagueName: "Dynasty Nine",
  sentence: "Not checked yet.",
  detail: "Sync to calculate it.",
};

describe("AttentionList", () => {
  it("renders nothing at all with no item", () => {
    expect(renderToStaticMarkup(<AttentionList items={[]} />)).toBe("");
  });

  it("is an ordered list under its h2, each item naming its league", () => {
    const html = renderToStaticMarkup(
      <AttentionList items={[linkItem("1")]} />,
    );
    expect(html).toContain('aria-labelledby="cockpit-attention-heading"');
    expect(html).toMatch(/<h2 id="cockpit-attention-heading"[^>]*>Needs your attention<\/h2>/);
    expect(html).toContain("<ol");
    expect(html).toContain("League 1");
    expect(html).toContain("The draft is live.");
    expect(html).toMatch(
      /<a [^>]*href="\/leagues\/1\/draft"[^>]*>Open the draft room<span class="sr-only">, League 1<\/span><\/a>/,
    );
    expect(html).not.toContain("aria-expanded");
  });

  it("gives an unchecked league the Sync button", () => {
    const html = renderToStaticMarkup(<AttentionList items={[unchecked]} />);
    expect(html).toContain(
      'aria-label="Sync Dynasty Nine now to calculate its Power Pulse standing."',
    );
    expect(html).not.toContain("<a ");
  });

  it("reports a league already queued by Sync all, with no button", () => {
    const html = renderToStaticMarkup(
      <AttentionList items={[unchecked]} jobStatuses={{ "9": "pending" }} />,
    );
    expect(html).toContain("Queued");
    expect(html).not.toContain("<button");
  });

  it("shows six items and a closed Show all disclosure for the rest", () => {
    const items = Array.from({ length: 8 }, (_, i) => linkItem(String(i + 1)));
    const html = renderToStaticMarkup(<AttentionList items={items} />);
    expect(html.match(/<li/g)).toHaveLength(8);
    expect(html.match(/<li hidden=""/g)).toHaveLength(2);
    const listId = /<ol id="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain(`aria-expanded="false" aria-controls="${listId}"`);
    expect(html).toContain("Show all 8");
  });

  it("has no disclosure at exactly six", () => {
    const items = Array.from({ length: 6 }, (_, i) => linkItem(String(i + 1)));
    const html = renderToStaticMarkup(<AttentionList items={items} />);
    expect(html).not.toContain("<button");
    expect(html).not.toContain('hidden=""');
  });
});
