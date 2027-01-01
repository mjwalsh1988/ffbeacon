/**
 * The on-site notice the Privacy Policy and the Terms promise for a change that
 * matters. For the next such change, set the date to the release day and list
 * the pages that changed.
 */
export const POLICY_NOTICE_DAYS = 5;

export const POLICY_NOTICE = {
  /** The release day, as the changed pages print it. */
  date: "2026-12-30",
  pages: [
    { href: "/privacy", label: "Privacy Policy" },
    { href: "/terms", label: "Terms of Service" },
  ],
} as const;

export const POLICY_NOTICE_COOKIE = "ffb-policy-notice";
export const POLICY_NOTICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Shown from the change until the window ends, unless this change was dismissed. */
export function policyNoticeDue(dismissed: string | null | undefined, now: Date): boolean {
  const start = Date.parse(`${POLICY_NOTICE.date}T00:00:00Z`);
  // The date is an Eastern calendar day and the release can land late on it, which is
  // already the next day in UTC. Two spare days keep the promised days whole at any hour.
  const end = start + (POLICY_NOTICE_DAYS + 2) * 24 * 60 * 60 * 1000;
  return dismissed !== POLICY_NOTICE.date && now.getTime() < end;
}
