import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HowLedgerWorks } from "./how-it-works";

const textFor = (gradedWeeks: number[]) =>
  renderToStaticMarkup(<HowLedgerWorks gradedWeeks={gradedWeeks} ungradableSlots={[]} />);

describe("HowLedgerWorks week range", () => {
  it.each([
    [[], "no weeks yet"],
    [[4], "week 4"],
    [[1, 2, 3], "weeks 1 to 3"],
    [[1, 2, 3, 11, 12, 13, 14, 15], "weeks 1 to 3 and 11 to 15"],
    [[1, 3, 5, 6], "weeks 1, 3 and 5 to 6"],
  ])("describes %j", (weeks, words) => {
    expect(textFor(weeks)).toContain(`It covers ${words}, and`);
  });
});
