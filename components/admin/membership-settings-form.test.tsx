import { fakeDocument, FakeElement, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { soldPeriodsWarning } from "@/app/admin/membership/settings/date-change";
import { draftFromSettings } from "@/app/admin/membership/settings/form-model";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "@/lib/membership/default-settings";

const { save } = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  unstable_rethrow: vi.fn(),
}));
vi.mock("@/app/admin/membership/settings/actions", () => ({ saveMembershipSettingsAction: save }));
// React reads a submitted form this way, and the fake one is no real form.
vi.stubGlobal("FormData", class {});
// The fake page has no modal dialogs and no select options.
Object.assign(FakeElement.prototype, { showModal: vi.fn(), close: vi.fn(), options: [] });

const { MembershipSettingsForm } = await import("./membership-settings-form");
const draft = draftFromSettings(DEFAULT_MEMBERSHIP_SETTINGS);
const form = <MembershipSettingsForm initial={draft} initialUpdatedAt={null} reviews={[]} dateWarning={soldPeriodsWarning(3)} />;

/** Submit the form, press the named dialog button if any, and read the status. */
async function submitThen(answer?: string) {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(form));
  const fire = (target: FakeElement | null | undefined, type: string) =>
    act(async () => {
      if (!target) throw new Error("nothing to press");
      target.dispatchEvent(new FakeEvent(type, { button: 0 }));
      await new Promise((done) => setTimeout(done, 5));
    });
  await fire(container.querySelector("form"), "submit");
  if (answer) {
    await fire([...container.querySelectorAll("button")].find((b) => b.textContent === answer), "click");
  }
  const status = container.querySelector("[role=status]")?.textContent;
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  return status;
}

beforeEach(() => void save.mockReset());

describe("MembershipSettingsForm", () => {
  it("ties the warning about sold memberships to the date field", () => {
    const html = renderToStaticMarkup(form);
    expect(html).toContain("3 sold membership periods are running or still to come.");
    expect(html).toContain(
      'aria-describedby="membership-programStartsOn-help membership-programStartsOn-warning"',
    );
    expect(soldPeriodsWarning(0)).toBeUndefined();
    expect(soldPeriodsWarning(null)).toContain("could not be read");
  });

  it("says a review code's months can count from the start of Beacon Plus", () => {
    expect(renderToStaticMarkup(form)).toContain(
      "after it is issued, or after Beacon Plus starts if that is later.",
    );
  });

  it("sends the date question's key only after a yes", async () => {
    const question = { key: "k", title: "Move the paywall date?", body: "2 sold." };
    const asked = { ok: false, error: "Nothing is saved yet.", question };
    save.mockResolvedValueOnce(asked).mockResolvedValueOnce({ ok: true, message: "Saved.", draft, updatedAt: "2027-01-10T17:00:00Z" });
    expect(await submitThen("Move the date and save")).toBe("Saved.");
    expect(save.mock.calls.map((call) => call[1])).toEqual([undefined, "k"]);

    save.mockReset().mockResolvedValue(asked);
    expect(await submitThen("Do not save")).toContain("Nothing was saved.");
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("says the outcome is unknown when no answer arrives", async () => {
    save.mockRejectedValue(new Error("Failed to fetch"));
    expect(await submitThen()).toContain("may or may not have been saved. Reload the page");
  });
});
