/** A list that could not be built is never worded as unpublished projections (audit 307). */
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ToughestCallsResult } from "@/lib/start-sit/toughest-calls";
import { ToughestCalls } from "./toughest-calls";

const render = (result: ToughestCallsResult | null, missing?: "format" | "rankings") =>
  renderToStaticMarkup(
    <ToughestCalls result={result} missing={missing} basePath="/tools/who-should-i-start" week={5} />,
  );

describe("the toughest calls section", () => {
  it.each([
    [undefined, "The toughest calls could not be loaded. Reload the page to try again."],
    ["format" as const, "because no scoring format is available right now."],
    ["rankings" as const, "because no player rankings are available for this scoring format right now."],
  ])("says what went wrong (%s)", (missing, sentence) => {
    const html = render(null, missing);
    expect(html).toContain(sentence);
    expect(html).not.toContain("not published");
  });

  it("keeps the unpublished sentence for a good read with no pairs", () => {
    const html = render({ grid: [], byPosition: {} as ToughestCallsResult["byPosition"] });
    expect(html).toContain("projections are not published yet");
  });
});
