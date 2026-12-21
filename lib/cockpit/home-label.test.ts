import { describe, expect, it } from "vitest";
import {
  COCKPIT_HOME_NAV_LABEL,
  HOME_NAV_LABEL,
  homeNavLabel,
} from "./home-label";

describe("homeNavLabel", () => {
  it("is My cockpit for a signed-in reader with the member home on", () => {
    expect(homeNavLabel(true, true)).toBe("My cockpit");
  });

  it("is Home for everyone else", () => {
    expect(homeNavLabel(true, false)).toBe("Home");
    expect(homeNavLabel(false, true)).toBe("Home");
    expect(homeNavLabel(false, false)).toBe("Home");
  });

  it("uses the two exported labels", () => {
    expect(HOME_NAV_LABEL).toBe("Home");
    expect(COCKPIT_HOME_NAV_LABEL).toBe("My cockpit");
  });
});
