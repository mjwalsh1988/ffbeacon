import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseRoleInput } from "./role-input";
import {
  createRole,
  deleteRole,
  listRoles,
  setMemberRole,
  updateRole,
} from "./roles-store";

const ACTOR = "11111111-1111-1111-1111-111111111111";
const MEMBER = "22222222-2222-2222-2222-222222222222";
const ROLE = "44444444-4444-4444-4444-444444444444";

type DbError = { code: string; message: string };

/** What the roles table read answers. */
let roleRead: { data: unknown; error: DbError | null };
let rpcAnswer: { data: unknown; error: DbError | null };

const rpc = vi.fn(async () => rpcAnswer);

function from() {
  const builder = {
    select: () => builder,
    eq: () => builder,
    order: () => builder,
    maybeSingle: () => builder,
    then: (resolve: (value: typeof roleRead) => unknown) => resolve(roleRead),
  };
  return builder;
}

const db = { from, rpc } as unknown as Parameters<typeof createRole>[0];

beforeEach(() => {
  roleRead = { data: { slug: "mods", is_system: false }, error: null };
  rpcAnswer = { data: null, error: null };
  rpc.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const input = {
  slug: "mods",
  name: "Helpers",
  description: "",
  badgeStyle: "tag_lamp",
  badgeLabel: "Help",
  sortOrder: 30,
  permissions: ["mock_draft.moderate_chat"],
};

const raised = (code: string, message = "boom") => {
  rpcAnswer = { data: null, error: { code, message } };
};

describe("parseRoleInput", () => {
  it("trims text and drops fields the form may not send", () => {
    const parsed = parseRoleInput({
      ...input,
      name: "  Helpers ",
      is_system: true,
      is_admin: true,
    });
    expect(parsed.ok && parsed.value.name).toBe("Helpers");
    expect(parsed.ok && Object.keys(parsed.value)).not.toContain("is_system");
    expect(parsed.ok && Object.keys(parsed.value)).not.toContain("is_admin");
  });

  it.each([
    ["a permission that is not listed", { permissions: ["is_admin"] }],
    ["an unknown badge style", { badgeStyle: "gold" }],
    ["a blank name", { name: "   " }],
    ["a long badge text", { badgeLabel: "x".repeat(21) }],
    ["a slug with spaces", { slug: "my role" }],
    ["a fractional order", { sortOrder: 1.5 }],
    ["an order that is not a number", { sortOrder: Number.NaN }],
  ])("refuses %s", (_label, change) => {
    expect(parseRoleInput({ ...input, ...change }).ok).toBe(false);
  });

  it("refuses something that is not an object", () => {
    expect(parseRoleInput(null).ok).toBe(false);
  });
});

describe("listRoles", () => {
  it("takes each member count from the one read", async () => {
    roleRead = {
      data: [
        {
          id: ROLE,
          slug: "mods",
          role_permissions: [],
          user_roles: [{ count: 3 }],
        },
      ],
      error: null,
    };
    expect((await listRoles(db))[0].memberCount).toBe(3);
  });
});

describe("createRole", () => {
  it("makes one call that carries who made it", async () => {
    expect(await createRole(db, ACTOR, input)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("role_create", {
      p_actor: ACTOR,
      p_slug: "mods",
      p_name: "Helpers",
      p_description: "",
      p_badge_style: "tag_lamp",
      p_badge_label: "Help",
      p_sort_order: 30,
      p_permissions: ["mock_draft.moderate_chat"],
    });
  });

  it("refuses order 0 without calling", async () => {
    expect((await createRole(db, ACTOR, { ...input, sortOrder: 0 })).ok).toBe(
      false,
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['unique constraint "roles_name_lower_key"', "that name"],
    ['unique constraint "roles_slug_key"', "that short code"],
  ])("says which is taken for %s", async (message, words) => {
    raised("23505", message);
    expect(await createRole(db, ACTOR, input)).toMatchObject({
      ok: false,
      error: expect.stringContaining(words),
    });
  });
});

describe("updateRole", () => {
  it("keeps a system role's slug", async () => {
    roleRead = { data: { slug: "admin", is_system: true }, error: null };
    expect((await updateRole(db, ACTOR, ROLE, input)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["a custom role", "mods", false],
    ["the Staff role", "staff", true],
  ])("refuses order 0 for %s", async (_label, slug, isSystem) => {
    roleRead = { data: { slug, is_system: isSystem }, error: null };
    const result = await updateRole(db, ACTOR, ROLE, {
      ...input,
      slug,
      sortOrder: 0,
    });
    expect(result.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("allows order 0 for Admin", async () => {
    roleRead = { data: { slug: "admin", is_system: true }, error: null };
    const result = await updateRole(db, ACTOR, ROLE, {
      ...input,
      slug: "admin",
      sortOrder: 0,
    });
    expect(result).toEqual({ ok: true });
  });

  it("marks a role that has gone as stale, before or during the change", async () => {
    raised("P0002");
    expect(await updateRole(db, ACTOR, ROLE, input)).toMatchObject({
      ok: false,
      stale: true,
    });
    roleRead = { data: null, error: null };
    expect(await updateRole(db, ACTOR, ROLE, input)).toMatchObject({
      ok: false,
      stale: true,
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("does not report a failed write as saved", async () => {
    raised("XX000");
    expect(await updateRole(db, ACTOR, ROLE, input)).toEqual({
      ok: false,
      error: "The change was not saved. Try again.",
    });
  });
});

describe("deleteRole", () => {
  it("deletes when the count still matches", async () => {
    rpcAnswer = { data: 2, error: null };
    expect(await deleteRole(db, ACTOR, ROLE, 2)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("role_delete", {
      p_actor: ACTOR,
      p_role: ROLE,
      p_confirmed_members: 2,
    });
  });

  it("says the new count when it changed", async () => {
    rpcAnswer = { data: 1, error: null };
    expect(await deleteRole(db, ACTOR, ROLE, 0)).toMatchObject({
      ok: false,
      error: expect.stringContaining("changed to 1"),
    });
  });

  it("refuses a count that is not a whole number without calling", async () => {
    expect((await deleteRole(db, ACTOR, ROLE, "0")).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["P0002", "no longer exists"],
    ["FB003", "cannot be deleted"],
  ])("explains %s", async (code, words) => {
    raised(code);
    expect(await deleteRole(db, ACTOR, ROLE, 0)).toMatchObject({
      error: expect.stringContaining(words),
    });
  });
});

describe("setMemberRole", () => {
  const change = { userId: MEMBER, roleId: ROLE, grant: true };

  it("makes one call that carries who did it", async () => {
    expect(await setMemberRole(db, ACTOR, change)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("member_role_set", {
      p_actor: ACTOR,
      p_user: MEMBER,
      p_role: ROLE,
      p_grant: true,
    });
  });

  it("refuses a bad id without calling", async () => {
    const result = await setMemberRole(db, ACTOR, { ...change, userId: "x" });
    expect(result.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["P0002", "That role no longer exists.", true],
    ["FB001", "That account already has this role.", true],
    ["FB002", "That account no longer has this role.", true],
    ["23503", "That account no longer exists.", undefined],
    ["XX000", "The change was not saved. Try again.", undefined],
  ])("maps %s to its message", async (code, error, isStale) => {
    raised(code);
    const result = await setMemberRole(db, ACTOR, change);
    expect(result).toEqual(
      isStale ? { ok: false, error, stale: true } : { ok: false, error },
    );
  });
});
