import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyFix, bundlePath, TARGETS } from "./react-hydration-fix.mjs";

const UNFIXED = `    case 5:
      resetHooksOnUnwind(next);
    default:
      unwindInterruptedWork(current, next),
        (next = beginWork(current, next, entangledRenderLanes));
`;

describe("applyFix", () => {
  it("adds the fix between the reset and the retry, once", () => {
    const fixed = applyFix(UNFIXED, "next");
    expect(fixed).toBe(`    case 5:
      resetHooksOnUnwind(next);
      var fiber = next;
      fiber === hydrationParentFiber &&
        (isHydrating
          ? (popToNextHostParent(fiber),
            5 === fiber.tag &&
              null != fiber.stateNode &&
              (nextHydratableInstance = fiber.stateNode))
          : (popToNextHostParent(fiber), (isHydrating = !0)));
    default:
      unwindInterruptedWork(current, next),
        (next = beginWork(current, next, entangledRenderLanes));
`);
    expect(applyFix(fixed, "next")).toBe(fixed);
  });

  it("keeps the line endings of the file", () => {
    const fixed = applyFix(UNFIXED.replaceAll("\n", "\r\n"), "next");
    expect(fixed.replaceAll("\r\n", "")).not.toContain("\n");
  });

  it("stops when the code is not what is expected", () => {
    expect(() => applyFix("something else", "next")).toThrow("found 0");
    expect(() => applyFix(UNFIXED + UNFIXED, "next")).toThrow("found 2");
  });

  it.each(TARGETS)("fits the installed Next: $file", ({ file, variable }) => {
    const fixed = applyFix(readFileSync(bundlePath(file), "utf8"), variable);
    expect(fixed).toContain("(nextHydratableInstance = fiber.stateNode)");
    expect(applyFix(fixed, variable)).toBe(fixed);
  });
});
