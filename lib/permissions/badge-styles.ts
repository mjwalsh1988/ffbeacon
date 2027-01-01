/**
 * Owns the set of role badge styles and the shape of a member's badge (mock
 * draft plan section 11.5). No server imports, so client components such as the
 * roles form can use it. The list matches the badge_style check constraint in
 * migration 0454.
 */

export const BADGE_STYLES = [
  "mark_full",
  "mark_outline",
  "tag_violet",
  "tag_lamp",
  "tag_flare",
  "tag_outline",
] as const;

export type BadgeStyle = (typeof BADGE_STYLES)[number];

export interface MemberBadge {
  style: BadgeStyle;
  label: string;
}

export function isBadgeStyle(value: string): value is BadgeStyle {
  return (BADGE_STYLES as readonly string[]).includes(value);
}
