import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ prefsFail: false, accountFails: false, bio: "Hello" }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedPage: async () => null }));
vi.mock("@/lib/supabase/server", () => {
  const q = {
    select: () => q,
    eq: () => q,
    maybeSingle: async () =>
      m.prefsFail
        ? { data: null, error: { message: "down" } }
        : { data: { first_name: "Sam", last_name: null, bio: m.bio, avatar_path: null }, error: null },
  };
  return {
    createClient: async () => ({
      from: () => q,
      auth: { getUser: async () => ({ data: { user: { id: "u1", user_metadata: {} } } }) },
    }),
  };
});
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  loadSavedSleeperHandle: async (_client: unknown, options?: { onReadFailed: () => void }) => {
    if (m.accountFails) options?.onReadFailed();
    return null;
  },
}));
vi.mock("@/lib/sleeper-handle/limit", () => ({ loadSleeperSaveLimit: async () => null }));
vi.mock("@/components/sleeper-handle/account-manager", () => ({ SleeperAccountManager: () => <p>MANAGER</p> }));
vi.mock("./profile-form", () => ({ ProfileForm: (p: { initialBio: string }) => <p>FORM:{p.initialBio}</p> }));
vi.mock("./avatar-uploader", () => ({ AvatarUploader: () => <p>UPLOADER</p> }));

import ProfilePage from "./page";

const html = async () => renderToStaticMarkup(await ProfilePage()).replace(/<!--.*?-->/g, "");

beforeEach(() => {
  m.prefsFail = false;
  m.accountFails = false;
});

describe("the profile page", () => {
  it("shows the forms when both reads work", async () => {
    const page = await html();
    expect(page).toContain("FORM:Hello");
    expect(page).toContain("UPLOADER");
    expect(page).toContain("You have not saved a Sleeper account yet.");
    expect(page).toContain("MANAGER");
  });

  it("does not say no account is saved when the read failed", async () => {
    m.accountFails = true;
    const page = await html();
    expect(page).toContain("We could not read your saved Sleeper account right now. Reload the page.");
    expect(page).not.toContain("You have not saved a Sleeper account yet.");
    expect(page).not.toContain("MANAGER");
    expect(page).toContain("FORM:Hello");
  });

  it("shows no blank form to save over a profile it could not read", async () => {
    m.prefsFail = true;
    const page = await html();
    expect(page).toContain("We could not read your profile right now. Reload the page.");
    expect(page).not.toContain("FORM:");
    expect(page).not.toContain("UPLOADER");
  });
});
