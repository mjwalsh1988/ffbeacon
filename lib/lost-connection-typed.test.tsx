import {
  byRole,
  fire,
  mount,
  queryRole,
  tick,
  type,
  unmount,
  all,
} from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileForm } from "@/app/my-beacon/profile/profile-form";
import { CategoriesManager } from "@/components/admin/beacon-brief/categories-manager";
import { LOST_CREATE, LOST_SAVE } from "./lost-connection";

/** A lost answer leaves what was typed in the field and never says to reload. */

const actions = vi.hoisted(() => ({ saveProfile: vi.fn(), createCategory: vi.fn() }));
vi.mock("@/app/my-beacon/profile/actions", () => actions);
vi.mock("@/app/admin/beacon-brief/actions", () => actions);
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: vi.fn() }),
}));

const element = (name: string) => all().filter((el) => el.nodeName === name);
const submit = async () => {
  await fire(element("FORM")[0]!, "submit");
  await tick();
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  actions.saveProfile.mockRejectedValue(new TypeError("Failed to fetch"));
  actions.createCategory.mockRejectedValue(new TypeError("Failed to fetch"));
  vi.stubGlobal("FormData", class {});
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a lost answer on a form with typed text", () => {
  it("keeps the bio and says to save again", async () => {
    await mount(
      <ProfileForm initialFirstName="" initialLastName="" initialDisplayName="" initialBio="" />,
    );
    const bio = element("TEXTAREA")[0]!;
    await type(bio, "A long bio");
    await submit();
    expect(queryRole("alert")?.textContent).toBe(LOST_SAVE.error);
    expect((bio as unknown as { value: string }).value).toBe("A long bio");
    expect(LOST_SAVE.error).not.toMatch(/reload/i);
  });

  it("keeps a new category and says to check before saving again", async () => {
    await mount(<CategoriesManager categories={[]} />);
    const name = element("INPUT")[0]!;
    await type(name, "Injuries");
    await submit();
    expect(byRole("button", "Add category")).toBeTruthy();
    expect(element("P").map((p) => p.textContent)).toContain(`Failed: ${LOST_CREATE.error}`);
    expect((name as unknown as { value: string }).value).toBe("Injuries");
  });
});
