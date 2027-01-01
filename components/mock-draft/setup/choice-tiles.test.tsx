import "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName, click, description, mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { tags, text } from "../draft/draft-fixtures";
import { ChoiceTiles } from "./choice-tiles";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const options = [
  { value: "a", title: "Snake", help: "Turns around" },
  { value: "b", title: "3RR" },
];
const advanced = { summary: "Advanced order", options: [{ value: "c", title: "Linear", help: "Same way" }] };

it("is one named radio group that reads its error on one radio only", async () => {
  const onChange = vi.fn();
  await mount(
    <ChoiceTiles id="g" legend="Draft order" options={options} advanced={advanced} value="a" error="Pick a draft order." onChange={onChange} />,
  );
  expect(tags("legend")[0]!.textContent).toBe("Draft order");
  const radios = tags("input");
  expect(radios.map(accessibleName)).toEqual(["Snake", "3RR", "Linear"]);
  expect(new Set(radios.map((radio) => radio.getAttribute("name")))).toEqual(new Set(["g"]));
  expect(radios.map(description)).toEqual(["Turns around | Pick a draft order.", "", "Same way"]);
  const group = tags("fieldset")[0]!;
  expect(group.getAttribute("role")).toBe("radiogroup");
  expect(accessibleName(group)).toBe("Draft order");
  expect(group.getAttribute("aria-invalid")).toBe("true");
  expect(group.hasAttribute("aria-describedby")).toBe(false);
  await click(radios[1]!);
  expect(onChange).toHaveBeenCalledWith("b");
});

it("keeps the disclosure open while its choice is in use", async () => {
  await mount(<ChoiceTiles id="g" legend="Draft order" options={options} advanced={advanced} value="c" onChange={() => {}} />);
  expect(tags("details")[0]!.hasAttribute("open")).toBe(true);
  expect(text()).toContain("Advanced order, open while Linear is chosen");
});

it("puts the error on the first radio when none is checked", async () => {
  await mount(<ChoiceTiles id="g" legend="Draft order" options={options} value={null} error="Pick one." onChange={() => {}} />);
  expect(tags("input").map(description)).toEqual(["Turns around | Pick one.", ""]);
});

it("marks the disclosure, lines titles up at the top and fills the row with two choices", async () => {
  await mount(<ChoiceTiles id="g" legend="Draft order" options={options} advanced={advanced} value="a" onChange={() => {}} />);
  expect(tags("summary")[0]!.textContent).toBe("+-Advanced order");
  const tiles = tags("label").map((el) => el.getAttribute("class")!);
  expect(tiles.every((look) => look.includes("justify-start"))).toBe(true);
  expect(tiles[0]).toContain("dark:border-lamp");
  expect(tags("div").some((el) => el.getAttribute("class")?.includes("xl:grid-cols"))).toBe(false);
});
