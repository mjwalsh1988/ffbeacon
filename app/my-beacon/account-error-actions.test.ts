/**
 * The account, board and profile actions answer a failure with a plain
 * sentence. The raw provider or database message never reaches the page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const RAW = "relation auth.tokens missing";

type Failure = { code: string; message: string; reasons?: string[] } | null;

const h = vi.hoisted(() => ({
  signOut: null as unknown,
  updateUser: null as unknown,
  unlink: null as unknown,
  write: null as unknown,
  identities: [] as { identity_id: string; id: string; provider: string }[],
  updateArgs: [] as unknown[],
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ origin: "https://ffbeacon.com" }),
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  suspendedRefusal: async () => null,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/membership/settings", async () => {
  const { mergeMembershipSettings } = await import("@/lib/membership/default-settings");
  return { loadMembershipSettingsStrict: async () => mergeMembershipSettings({}) };
});
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({ rpc: async () => ({ data: null, error: h.write }) }),
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: {
          user: {
            id: "u1",
            email: "old@example.com",
            identities: h.identities,
          },
        },
      }),
      signOut: async () => ({ error: h.signOut }),
      updateUser: async (...args: unknown[]) => {
        h.updateArgs = args;
        return { error: h.updateUser };
      },
      unlinkIdentity: async () => ({ error: h.unlink }),
    },
    // unlink reads true as "has a password"; a password change reads false as
    // "no current password to ask for".
    rpc: async () => ({ data: h.unlink ? true : false, error: null }),
    from: () => ({
      // The board count before a create.
      select: () => ({ eq: async () => ({ count: 0, error: null }) }),
      upsert: async () => ({ error: h.write }),
    }),
  }),
}));

import {
  changePassword,
  revokeOtherSessions,
  unlinkProviderIdentity,
  updateEmail,
} from "@/app/my-beacon/account/actions";
import { saveProfile } from "@/app/my-beacon/profile/actions";
import { createBoard } from "@/app/my-beacon/rankings/actions";

const failure = (code: string, reasons?: string[]): Failure => ({
  code,
  message: RAW,
  reasons,
});

const changeEmail = () => updateEmail("new@example.com");
const newPassword = () =>
  changePassword({ currentPassword: "", newPassword: "Zebra-Canyon-41-Lantern!" });
const disconnect = () => unlinkProviderIdentity("i1");
const profile = () =>
  saveProfile({ firstName: "A", lastName: "B", displayName: "C", bio: "" });

beforeEach(() => {
  h.signOut = h.updateUser = h.unlink = h.write = null;
  h.identities = ["google", "discord"].map((provider, i) => ({
    identity_id: `i${i + 1}`,
    id: `i${i + 1}`,
    provider,
  }));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("updateEmail", () => {
  it("brings both links back to the callback", async () => {
    expect(await changeEmail()).toEqual({ ok: true });
    expect(h.updateArgs).toEqual([
      { email: "new@example.com" },
      { emailRedirectTo: "https://ffbeacon.com/auth/callback?flow=email_change" },
    ]);
  });

  it.each([
    ["email_exists", "That email is already in use."],
    ["user_already_exists", "That email is already in use."],
    ["email_address_invalid", "Enter a valid email address."],
    ["validation_failed", "Enter a valid email address."],
    [
      "over_email_send_rate_limit",
      "Too many emails were sent. Wait a few minutes and try again.",
    ],
    [
      "over_request_rate_limit",
      "Too many attempts. Wait a few minutes and try again.",
    ],
    ["unexpected_failure", "We could not change your email. Try again."],
  ])("%s", async (code, sentence) => {
    h.updateUser = failure(code);
    expect(await changeEmail()).toEqual({ ok: false, error: sentence });
  });
});

describe("changePassword", () => {
  it.each([
    [
      "same_password",
      undefined,
      "That is already your password. Choose a different one.",
    ],
    [
      "weak_password",
      ["pwned"],
      "That password has appeared in a known data breach. Choose a different one.",
    ],
    [
      "weak_password",
      ["length"],
      "That password is too weak. Choose a longer or more varied one.",
    ],
    [
      "reauthentication_needed",
      undefined,
      "Sign out, sign in again, then change your password.",
    ],
    [
      "over_request_rate_limit",
      undefined,
      "Too many attempts. Wait a few minutes and try again.",
    ],
    [
      "unexpected_failure",
      undefined,
      "We could not change your password. Try again.",
    ],
  ])("%s %s", async (code, reasons, sentence) => {
    h.updateUser = failure(code, reasons);
    expect(await newPassword()).toEqual({ ok: false, error: sentence });
  });
});

describe("unlinkProviderIdentity", () => {
  it.each([
    [
      "single_identity_not_deletable",
      "Connect another provider first.",
    ],
    [
      "email_conflict_identity_not_deletable",
      "We could not disconnect that account, because its email address is used by another FF Beacon account.",
    ],
    ["unexpected_failure", "We could not disconnect that account. Try again."],
  ])("%s", async (code, sentence) => {
    h.unlink = failure(code);
    expect(await disconnect()).toEqual({ ok: false, error: sentence });
  });

  it("refuses the only identity, password or not, without asking Supabase", async () => {
    h.identities = h.identities.slice(0, 1);
    h.unlink = failure("unexpected_failure");
    expect(await disconnect()).toEqual({ ok: false, error: "Connect another provider first." });
  });

  it("allows the provider beside an email identity to go", async () => {
    h.identities[1]!.provider = "email";
    expect(await disconnect()).toEqual({ ok: true });
  });
});

describe("the other actions", () => {
  it("revokeOtherSessions", async () => {
    h.signOut = failure("unexpected_failure");
    expect(await revokeOtherSessions()).toEqual({
      ok: false,
      error: "We could not sign out your other sessions. Try again.",
    });
  });

  it("createBoard", async () => {
    h.write = failure("42P01");
    expect(await createBoard("My board", "overall")).toEqual({
      ok: false,
      error: "Could not create the board. Please try again.",
    });
  });

  it("saveProfile, when the display name fails", async () => {
    h.updateUser = failure("unexpected_failure");
    expect(await profile()).toEqual({
      ok: false,
      error: "We could not save your profile. Try again.",
    });
  });

  it("saveProfile, when the name and bio fail", async () => {
    h.write = failure("42P01");
    expect(await profile()).toEqual({
      ok: false,
      error: "We could not save your profile. Try again.",
    });
  });
});
