import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyFix, bundlePath, TARGETS } from "./react-hydration-fix.mjs";

const UNFIXED = `    case 5:
      resetHooksOnUnwind(next);
    default:
      unwindInterruptedWork(current, next),
        (next = beginWork(current, next, entangledRenderLanes));
`;

/** What the first version of this script left behind, and what Next 16.2 ships. */
const FIRST_FIX_ONLY = `    case 5:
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
`;

const FIXED = `    case 27:
    case 5:
      resetHooksOnUnwind(next);
      var fiber = next;
      fiber === hydrationParentFiber &&
        (isHydrating
          ? (popToNextHostParent(fiber),
            5 === fiber.tag && null != fiber.stateNode
              ? (nextHydratableInstance = fiber.stateNode)
              : 27 === fiber.tag &&
                isSingletonScope(fiber.type) &&
                ((nextHydratableInstance = previousHydratableOnEnteringScopedSingleton),
                (previousHydratableOnEnteringScopedSingleton = null)))
          : (popToNextHostParent(fiber), (isHydrating = !0)));
    default:
      unwindInterruptedWork(current, next),
        (next = beginWork(current, next, entangledRenderLanes));
`;

describe("applyFix", () => {
  it("adds both fixes between the reset and the retry, once", () => {
    expect(applyFix(UNFIXED, "next")).toBe(FIXED);
    expect(applyFix(FIXED, "next")).toBe(FIXED);
  });

  it("brings a file with the first fix only up to date", () => {
    expect(applyFix(FIRST_FIX_ONLY, "next")).toBe(FIXED);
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
    const source = readFileSync(bundlePath(file), "utf8");
    const fixed = applyFix(source, variable);
    expect(fixed).toContain("(previousHydratableOnEnteringScopedSingleton = null)))\n");
    expect(fixed).toContain("function isSingletonScope(");
    expect(applyFix(fixed, variable)).toBe(fixed);
  });
});
