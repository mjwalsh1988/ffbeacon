import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SideGroup, type SideGroupProps } from "./side-group";

const render = (props: Partial<SideGroupProps> = {}) =>
  renderToStaticMarkup(
    <SideGroup
      headingId="h"
      heading="You send"
      tone="violet"
      placement="first"
      listLabel="Assets you send"
      emptyText="Nothing here yet."
      isEmpty
      {...props}
    />,
  );
const rows = (html: string) => [...html.matchAll(/row-start-(\d)/g)].map((m) => Number(m[1]));

describe("SideGroup", () => {
  it.each(["md", "lg"] as const)("gives every part its own shared row at %s", (splitAt) => {
    const html = render({
      splitAt,
      controls: "Controls",
      total: { label: "Total", value: "10" },
      footer: "Footer",
    });
    expect(rows(html)).toEqual([1, 2, 3, 4, 5]);
    expect(html.match(new RegExp(`${splitAt}:row-start-`, "g"))).toHaveLength(5);
    expect(html).toContain(
      `${splitAt}:row-span-5 ${splitAt}:grid ${splitAt}:grid-cols-1 ${splitAt}:[grid-template-rows:subgrid]`,
    );
  });

  it("keeps the rest in their rows when the optional parts are left out", () => {
    expect(rows(render())).toEqual([1, 3]);
    expect(rows(render({ footer: "Footer" }))).toEqual([1, 3, 5]);
  });

  it("shows the summary in the total's row, and only when there is no total", () => {
    const summary = "Total value 0";
    expect(render({ summary })).toContain('row-start-4">Total value 0</div>');
    expect(render({ summary, total: { label: "Total", value: "10" } })).not.toContain(summary);
  });
});
