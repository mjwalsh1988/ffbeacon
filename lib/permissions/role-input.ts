/**
 * Owns what a role may be made of: the limits, the shape a role form sends and
 * the check of it (mock draft plan section 11.6). The limits match the check
 * constraints in migrations 0454 and 0455. No server imports, so the roles
 * form can use the limits and types.
 */

import { z } from "zod";
import { BADGE_STYLES, type BadgeStyle } from "./badge-styles";
import { isPermissionKey, type PermissionKey } from "./keys";

export const ROLE_NAME_MAX = 40;
export const ROLE_SLUG_MIN = 2;
export const ROLE_SLUG_MAX = 40;
export const ROLE_DESCRIPTION_MAX = 200;
export const ROLE_BADGE_LABEL_MAX = 20;
export const ROLE_SORT_MAX = 9999;

export interface RoleInput {
  slug: string;
  name: string;
  description: string;
  badgeStyle: BadgeStyle;
  badgeLabel: string;
  sortOrder: number;
  permissions: PermissionKey[];
}

export interface RoleSummary extends Omit<
  RoleInput,
  "badgeStyle" | "permissions"
> {
  id: string;
  badgeStyle: string;
  permissions: string[];
  isSystem: boolean;
  memberCount: number;
}

export interface RoleOption {
  id: string;
  name: string;
}

const SLUG_MESSAGE = `The short code is ${ROLE_SLUG_MIN} to ${ROLE_SLUG_MAX} lowercase letters and numbers, with single hyphens between words.`;
const ORDER_MESSAGE = `Badge order is a whole number up to ${ROLE_SORT_MAX}. Only Admin uses 0; other roles start at 1.`;

const schema = z.object(
  {
    slug: z
      .string(SLUG_MESSAGE)
      .trim()
      .min(ROLE_SLUG_MIN, SLUG_MESSAGE)
      .max(ROLE_SLUG_MAX, SLUG_MESSAGE)
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, SLUG_MESSAGE),
    name: z
      .string("Enter a name.")
      .trim()
      .min(1, "Enter a name.")
      .max(
        ROLE_NAME_MAX,
        `Keep the name to ${ROLE_NAME_MAX} characters or fewer.`,
      ),
    description: z
      .string("That request was not understood.")
      .trim()
      .max(
        ROLE_DESCRIPTION_MAX,
        `Keep the description to ${ROLE_DESCRIPTION_MAX} characters or fewer.`,
      ),
    badgeStyle: z.enum(BADGE_STYLES, "Choose a badge style from the list."),
    badgeLabel: z
      .string("Enter the badge text.")
      .trim()
      .min(1, "Enter the badge text.")
      .max(
        ROLE_BADGE_LABEL_MAX,
        `Keep the badge text to ${ROLE_BADGE_LABEL_MAX} characters or fewer.`,
      ),
    sortOrder: z
      .number(ORDER_MESSAGE)
      .int(ORDER_MESSAGE)
      .min(0, ORDER_MESSAGE)
      .max(ROLE_SORT_MAX, ORDER_MESSAGE),
    permissions: z
      .array(
        z.custom<PermissionKey>(
          isPermissionKey,
          "One of those permissions does not exist.",
        ),
        "That request was not understood.",
      )
      .max(100, "That request was not understood."),
  },
  "That request was not understood.",
);

/** Checks what a role form sent. Extra fields, such as is_system, are dropped. */
export function parseRoleInput(
  raw: unknown,
): { ok: true; value: RoleInput } | { ok: false; error: string } {
  const result = schema.safeParse(raw);
  if (!result.success) {
    return {
      ok: false,
      error:
        result.error.issues[0]?.message ?? "That request was not understood.",
    };
  }
  return {
    ok: true,
    value: {
      ...result.data,
      permissions: [...new Set(result.data.permissions)],
    },
  };
}
