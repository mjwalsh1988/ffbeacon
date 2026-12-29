import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PickFinder } from "./rookie-classroom";

describe("the pick finder controls", () => {
  const html = renderToStaticMarkup(<PickFinder />);
  const teamsId = html.match(/<label for="([^"]+-teams)"[^>]*>Teams in your league<\/label>/)?.[1];
  const teamsSelect = html.match(/<select id="([^"]+-teams)"[^>]*>(.*?)<\/select>/);

  it("ties the teams label to its select", () => {
    expect(teamsId).toBeDefined();
    expect(teamsSelect?.[1]).toBe(teamsId);
  });

  it("offers 4 through 32 teams, with 12 selected", () => {
    const options = [...(teamsSelect?.[2] ?? "").matchAll(/<option value="(\d+)"( selected="")?>/g)];
    expect(options.map((o) => Number(o[1]))).toEqual(Array.from({ length: 29 }, (_, i) => i + 4));
    expect(options.filter((o) => o[2]).map((o) => o[1])).toEqual(["12"]);
  });

  it("has six round radios, with 4 checked", () => {
    // React orders input attributes itself, so match on the tag, then filter.
    const radios = (html.match(/<input [^>]*>/g) ?? []).filter((tag) => /name="[^"]+-rounds"/.test(tag));
    expect(radios).toHaveLength(6);
    expect(radios.filter((r) => r.includes("checked")).map((r) => r.match(/value="(\d+)"/)?.[1])).toEqual(["4"]);
  });
});
