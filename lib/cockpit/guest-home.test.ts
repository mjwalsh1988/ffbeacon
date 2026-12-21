import { describe, expect, it } from "vitest";
import {
  guestHomeFormTiming,
  showGuestHomeFormAfterCheck,
} from "./guest-home";

describe("guestHomeFormTiming", () => {
  it("renders the form with the page when there is no auth cookie", () => {
    expect(guestHomeFormTiming(false)).toBe("with-page");
  });

  it("asks the session first when the cookie is present", () => {
    expect(guestHomeFormTiming(true)).toBe("after-session-check");
  });
});

describe("showGuestHomeFormAfterCheck", () => {
  it("shows the form to a reader whose cookie did not hold a session", () => {
    expect(showGuestHomeFormAfterCheck(false)).toBe(true);
  });

  it("shows nothing to a signed-in reader", () => {
    expect(showGuestHomeFormAfterCheck(true)).toBe(false);
  });

  it("shows nothing when the check could not be made", () => {
    expect(showGuestHomeFormAfterCheck(null)).toBe(false);
  });
});
