/**
 * What the home entry is called in the site's menus (CK-T134).
 *
 * "Home" for everyone, except a signed-in reader while the cockpit.memberHome
 * switch is on: their "/" is the cockpit home, so the entry says so. One rule
 * for the desktop menu and the phone drawer (lib/nav-tree.ts) and the phone
 * bottom bar (components/mobile-tab-bar-slot.tsx).
 *
 * Only the label changes. The section id stays "home" and the link stays "/".
 * The breadcrumb's "Home" and the admin form's section name are other things
 * and are not touched.
 *
 * Pure and client-safe.
 */
export const HOME_NAV_LABEL = "Home";
export const COCKPIT_HOME_NAV_LABEL = "My cockpit";

export function homeNavLabel(
  isAuthenticated: boolean,
  memberHomeOn: boolean,
): string {
  return isAuthenticated && memberHomeOn
    ? COCKPIT_HOME_NAV_LABEL
    : HOME_NAV_LABEL;
}
