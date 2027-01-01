/**
 * Owns the list of permission keys a role can carry (mock draft plan section
 * 11.3). A key that is not in this list cannot be granted or checked. The
 * descriptions and groups are what the roles admin screen shows beside each
 * checkbox. Safe to import from client code.
 */

export interface PermissionDefinition {
  key: string;
  group: string;
  description: string;
}

export const PERMISSIONS = [
  {
    key: "mock_draft.publish_board",
    group: "Mock draft",
    description: "Offer a ranking board to everyone in mock drafts",
  },
  {
    key: "mock_draft.moderate_chat",
    group: "Mock draft",
    description: "Remove a chat message or mute a member in any room",
  },
  {
    key: "mock_draft.manage_rooms",
    group: "Mock draft",
    description: "Pause or close any room",
  },
  {
    key: "members.show_badge",
    group: "Members",
    description: "Show the badge for this role beside the member's name",
  },
] as const satisfies readonly PermissionDefinition[];

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

const KEYS: ReadonlySet<string> = new Set(PERMISSIONS.map((p) => p.key));

export function isPermissionKey(value: unknown): value is PermissionKey {
  return typeof value === "string" && KEYS.has(value);
}
