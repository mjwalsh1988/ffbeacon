import { fakeDocument } from "@/app/tools/trade-calculator/characterization-dom";
import {
  accessibleName,
  fire,
  mount,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CPU_MODES } from "@/lib/mock-draft/cpu-modes";
import { tags, text } from "../draft/draft-fixtures";
import { PlanTag } from "../plan-tag";
import { PlanExplainer, PlanSelect } from "./plan-select";

const said: string[] = [];
const announcer = { polite: (line: string) => said.push(line) };
vi.mock("../room-announcer", () => ({ useRoomAnnouncer: () => announcer }));

beforeEach(() => {
  vi.useFakeTimers();
  said.length = 0;
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

async function choose(value: string) {
  const select = tags("select")[0];
  Object.assign(select, { value });
  await fire(select, "change");
}

it("labels the select by team and offers random first, then every mode", async () => {
  const onChange = vi.fn();
  await mount(<PlanSelect seat={7} plan="mix" onChange={onChange} />);
  const select = tags("select")[0];
  expect(accessibleName(tags("label")[0])).toBe("Computer mode for team 7");
  expect(tags("label")[0].getAttribute("for")).toBe(select.id);
  expect(tags("option").map((o) => o.textContent)).toEqual(["Random", ...CPU_MODES.map((mode) => mode.label)]);
  expect(text()).toContain("Competitor");
  expect(fakeDocument.body).toBeTruthy();
});

it("offers only the modes the room can use", async () => {
  await mount(<PlanSelect seat={7} plan="mix" modes={[CPU_MODES[1]]} onChange={vi.fn()} />);
  expect(tags("option").map((o) => o.textContent)).toEqual(["Random", "Balanced"]);
});

it("announces a saved change, and says when one was not saved", async () => {
  const onChange = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
  await mount(<PlanSelect seat={7} plan="mix" onChange={onChange} />);
  await choose("rebuild");
  const failed = "Team 7 mode did not change. Try again.";
  expect(said).toEqual([failed]);
  expect(text()).toContain(failed);
  await choose("rebuild");
  expect(onChange).toHaveBeenLastCalledWith(7, "rebuild");
  expect(said).toEqual([failed, "Team 7 mode: Rebuilder."]);
  expect(text()).not.toContain(failed);
});

it("explains random and each mode, and tags one", async () => {
  await mount(
    <>
      <PlanExplainer />
      <PlanTag plan="win_now" />
    </>,
  );
  expect(tags("summary")[0].textContent).toBe("What the computer modes mean");
  expect(tags("dt")).toHaveLength(CPU_MODES.length + 1);
  expect(text()).toContain("Computer mode: Competitor");
});

it("treats a rejected save as not saved", async () => {
  await mount(<PlanSelect seat={7} plan="mix" onChange={() => Promise.reject(new Error("x"))} />);
  await choose("rebuild");
  expect(said).toEqual(["Team 7 mode did not change. Try again."]);
});

it("holds the choice while saving and sends a later one after", async () => {
  const answers: ((saved: boolean) => void)[] = [];
  const onChange = vi.fn(() => new Promise<boolean>((resolve) => answers.push(resolve)));
  await mount(<PlanSelect seat={7} plan="mix" onChange={onChange} />);
  await choose("rebuild");
  expect(tags("select")[0].getAttribute("aria-busy")).toBe("true");
  await choose("win_now");
  expect(onChange).toHaveBeenCalledTimes(1);
  await act(async () => answers[0](true));
  expect(onChange).toHaveBeenLastCalledWith(7, "win_now");
  await act(async () => answers[1](true));
  expect(said).toEqual(["Team 7 mode: Competitor."]);
});
