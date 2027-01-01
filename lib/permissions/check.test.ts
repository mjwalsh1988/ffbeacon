import { beforeEach, describe, expect, it, vi } from "vitest";

interface FakeRole {
  slug: string;
  name: string;
  badge_style: string;
  badge_label: string;
  sort_order: number;
  role_permissions: { permission_key: string }[];
}

const state = vi.hoisted(() => ({
  userId: "u1" as string | null,
  sessionAdmin: false,
  /** Keyed by user id, so a read for the wrong member finds the wrong rows. */
  roles: {} as Record<string, unknown[]>,
  admins: [] as string[],
  adminRole: null as unknown,
  /** A table whose read answers with an error object. */
  failing: null as string | null,
  getUserMode: "ok" as "ok" | "error" | "throw",
  adminClientThrows: false,
  isAdminRejects: false,
  filters: [] as string[],
}));

vi.mock("react", () => ({ cache: <T>(fn: T) => fn }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock("@/lib/admin-auth", () => ({
  getIsAdmin: async () => {
    if (state.isAdminRejects) throw new Error("boom");
    return state.sessionAdmin;
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => {
        if (state.getUserMode === "throw") throw new Error("boom");
        return {
          data: { user: state.userId ? { id: state.userId } : null },
          error: state.getUserMode === "error" ? { message: "boom" } : null,
        };
      },
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => {
  const result = (table: string, data: unknown) =>
    state.failing === table
      ? { data: null, error: { message: "boom" } }
      : { data, error: null };
  return {
    createAdminClient: () => {
      if (state.adminClientThrows) throw new Error("boom");
      return {
        from: (table: string) => ({
          select: () => ({
            in: (column: string, values: string[]) => {
              state.filters.push(`${table}.${column} in ${values.length}`);
              if (table === "user_roles") {
                const data = values.flatMap((id) =>
                  (state.roles[id] ?? []).map((roles) => ({
                    user_id: id,
                    roles,
                  })),
                );
                return Promise.resolve(result(table, data));
              }
              return {
                eq: async (flag: string, wanted: boolean) => {
                  const data =
                    table === "user_preferences" &&
                    flag === "is_admin" &&
                    wanted
                      ? values
                          .filter((id) => state.admins.includes(id))
                          .map((user_id) => ({ user_id }))
                      : [];
                  return result(table, data);
                },
              };
            },
            eq: (column: string, value: string) => {
              state.filters.push(`${table}.${column}=${value}`);
              if (table === "user_roles") {
                const held =
                  column === "user_id" ? (state.roles[value] ?? []) : [];
                return Promise.resolve(
                  result(
                    table,
                    held.map((roles) => ({ roles })),
                  ),
                );
              }
              let row: unknown = null;
              if (table === "roles" && column === "slug" && value === "admin") {
                row = state.adminRole;
              }
              if (table === "user_preferences" && column === "user_id") {
                row = { is_admin: state.admins.includes(value) };
              }
              return { maybeSingle: async () => result(table, row) };
            },
          }),
        }),
      };
    },
  };
});

import {
  hasPermission,
  hasPermissionForUser,
  requirePermission,
  resolveMemberBadge,
  resolveMemberBadges,
} from "./check";
import type { PermissionKey } from "./keys";

const KEY: PermissionKey = "mock_draft.moderate_chat";
const SHOW: PermissionKey = "members.show_badge";

function role(slug: string, sortOrder: number, keys: string[]): FakeRole {
  return {
    slug,
    name: slug,
    badge_style: "tag_lamp",
    badge_label: slug.toUpperCase(),
    sort_order: sortOrder,
    role_permissions: keys.map((permission_key) => ({ permission_key })),
  };
}

const BUILT_IN_ADMIN = { style: "mark_full", label: "Admin" };

beforeEach(() => {
  state.userId = "u1";
  state.sessionAdmin = false;
  state.roles = {};
  state.admins = [];
  state.adminRole = null;
  state.failing = null;
  state.getUserMode = "ok";
  state.adminClientThrows = false;
  state.isAdminRejects = false;
  state.filters = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("permission checks", () => {
  it("says no to a member with no role", async () => {
    expect(await hasPermission(KEY)).toBe(false);
    expect(await hasPermissionForUser("u1", KEY)).toBe(false);
  });

  it("passes a member whose role carries the key, and only that key", async () => {
    state.roles = { u1: [role("mods", 5, [KEY])] };
    expect(await hasPermission(KEY)).toBe(true);
    expect(await hasPermissionForUser("u1", KEY)).toBe(true);
    expect(await hasPermission("mock_draft.manage_rooms")).toBe(false);
  });

  it("reads only the named member's roles and admin flag", async () => {
    state.roles = {
      u1: [role("mods", 5, [KEY])],
      u2: [role("rooms", 5, ["mock_draft.manage_rooms"])],
    };
    expect(await hasPermissionForUser("u1", KEY)).toBe(true);
    expect(await hasPermissionForUser("u2", KEY)).toBe(false);
    expect(await hasPermissionForUser("u2", "mock_draft.manage_rooms")).toBe(
      true,
    );
    state.userId = "u2";
    expect(await hasPermission(KEY)).toBe(false);
    expect(state.filters).toContain("user_roles.user_id=u2");
    expect(state.filters).toContain("user_preferences.user_id=u2");
  });

  it("passes an admin for every key", async () => {
    state.sessionAdmin = true;
    state.admins = ["u1"];
    expect(await hasPermission(KEY)).toBe(true);
    expect(await hasPermissionForUser("u1", "mock_draft.manage_rooms")).toBe(
      true,
    );
  });

  it("fails closed on a query error", async () => {
    state.roles = { u1: [role("mods", 5, [KEY])] };
    state.failing = "user_roles";
    expect(await hasPermission(KEY)).toBe(false);
    expect(await hasPermissionForUser("u1", KEY)).toBe(false);
    state.failing = "user_preferences";
    expect(await hasPermissionForUser("u1", KEY)).toBe(false);
  });

  it("fails closed when the admin client throws", async () => {
    state.roles = { u1: [role("mods", 5, [KEY])] };
    state.adminClientThrows = true;
    expect(await hasPermission(KEY)).toBe(false);
    expect(await hasPermissionForUser("u1", KEY)).toBe(false);
  });

  it("fails closed when the admin check rejects", async () => {
    state.roles = { u1: [role("mods", 5, [KEY])] };
    state.isAdminRejects = true;
    expect(await hasPermission(KEY)).toBe(false);
  });

  it.each(["error", "throw"] as const)(
    "treats a getUser %s as signed out",
    async (mode) => {
      state.roles = { u1: [role("mods", 5, [KEY])] };
      state.sessionAdmin = true;
      state.getUserMode = mode;
      expect(await hasPermission(KEY)).toBe(false);
      await expect(requirePermission(KEY, "/x")).rejects.toThrow(
        "redirect:/login?next=%2Fx",
      );
    },
  );

  it("fails closed with no session", async () => {
    state.userId = null;
    state.sessionAdmin = true;
    expect(await hasPermission(KEY)).toBe(false);
    expect(await hasPermissionForUser("", KEY)).toBe(false);
  });

  it("fails closed on an unknown key, even for an admin", async () => {
    state.sessionAdmin = true;
    state.admins = ["u1"];
    const unknown = "mock_draft.nope" as PermissionKey;
    expect(await hasPermission(unknown)).toBe(false);
    expect(await hasPermissionForUser("u1", unknown)).toBe(false);
  });

  it("redirects from requirePermission", async () => {
    state.userId = null;
    await expect(requirePermission(KEY, "/x")).rejects.toThrow(
      "redirect:/login?next=%2Fx",
    );
    state.userId = "u1";
    await expect(requirePermission(KEY)).rejects.toThrow("redirect:/my-beacon");
    state.roles = { u1: [role("mods", 5, [KEY])] };
    expect(await requirePermission(KEY)).toEqual({ userId: "u1" });
  });
});

describe("member badge", () => {
  it("takes the lowest sort_order among roles that show a badge", async () => {
    state.roles = {
      u1: [
        role("later", 20, [SHOW]),
        role("silent", 1, [KEY]),
        role("first", 10, [SHOW]),
      ],
      u2: [role("other", 2, [SHOW])],
    };
    expect(await resolveMemberBadge("u1")).toEqual({
      style: "tag_lamp",
      label: "FIRST",
    });
    expect((await resolveMemberBadge("u2"))?.label).toBe("OTHER");
  });

  it("gives an admin with no badge role the Admin badge", async () => {
    state.admins = ["u1"];
    state.adminRole = role("admin", 0, []);
    expect((await resolveMemberBadge("u1"))?.label).toBe("ADMIN");
    state.failing = "roles";
    expect(await resolveMemberBadge("u1")).toEqual(BUILT_IN_ADMIN);
  });

  it("shows Admin for an admin who also holds Staff", async () => {
    state.admins = ["u1"];
    state.roles = { u1: [role("staff", 10, [SHOW])] };
    state.adminRole = role("admin", 0, []);
    expect((await resolveMemberBadge("u1"))?.label).toBe("ADMIN");
    state.failing = "roles";
    expect(await resolveMemberBadge("u1")).toEqual(BUILT_IN_ADMIN);
  });

  it("uses plain sort_order between Admin and a custom role", async () => {
    state.admins = ["u1"];
    state.roles = { u1: [role("founder", 1, [SHOW])] };
    state.adminRole = role("admin", 5, []);
    expect((await resolveMemberBadge("u1"))?.label).toBe("FOUNDER");
  });

  it("is null with no badge role, and on a failed read", async () => {
    state.roles = { u1: [role("silent", 1, [KEY])] };
    expect(await resolveMemberBadge("u1")).toBeNull();
    state.failing = "user_roles";
    expect(await resolveMemberBadge("u1")).toBeNull();
    state.failing = null;
    state.adminClientThrows = true;
    expect(await resolveMemberBadge("u1")).toBeNull();
  });
});

describe("member badges for a list", () => {
  it("gives each member their own badge and leaves out the rest, in one read", async () => {
    state.roles = {
      u1: [role("later", 20, [SHOW]), role("first", 10, [SHOW])],
      u2: [role("silent", 1, [KEY])],
    };
    state.admins = ["u3"];
    state.adminRole = role("admin", 0, []);
    const badges = await resolveMemberBadges(["u1", "u2", "u3", "u4", "u1"]);
    expect([...badges.keys()]).toEqual(["u1", "u3"]);
    expect(badges.get("u1")?.label).toBe("FIRST");
    expect(badges.get("u3")?.label).toBe("ADMIN");
    expect(state.filters.filter((f) => f.startsWith("user_roles"))).toEqual([
      "user_roles.user_id in 4",
    ]);
  });

  it("splits a long list into chunks of 100", async () => {
    state.roles = { u149: [role("first", 10, [SHOW])] };
    const badges = await resolveMemberBadges(
      Array.from({ length: 150 }, (_, i) => `u${i}`),
    );
    expect(badges.get("u149")?.label).toBe("FIRST");
    expect(state.filters).toContain("user_roles.user_id in 50");
  });

  it.each(["user_roles", "user_preferences"])(
    "is empty when %s cannot be read",
    async (table) => {
      state.roles = { u1: [role("first", 10, [SHOW])] };
      state.failing = table;
      expect(await resolveMemberBadges(["u1"])).toEqual(new Map());
    },
  );

  it("reads nothing for no members", async () => {
    expect(await resolveMemberBadges([])).toEqual(new Map());
    expect(state.filters).toEqual([]);
  });
});
