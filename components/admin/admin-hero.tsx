/**
 * Admin index hero. Carries the single H1 for the /admin overview page. It is
 * intentionally NOT in the admin layout: every other admin page owns its own
 * unique H1 (cron logs, and each Values, Rankings, & Sources sub-page via
 * BeaconPageShell), so screen-reader heading navigation lands on a page-specific
 * H1 everywhere.
 */
export function AdminHero() {
  // Rendered inside the admin content container, so this component does not
  // re-apply width or horizontal padding. A kicker, then the title set in the
  // display face (the heavy page rule is drawn once, under the masthead).
  return (
    <header>
      <p className="ss-kicker">Admin</p>
      <h1 className="ss-display mt-2 max-w-3xl text-[clamp(40px,5vw,64px)]">
        System control panel
      </h1>
      <p className="mt-4 max-w-2xl text-ink-muted">
        Health, activity, and operational logs for FF Beacon. Visible only to
        admins.
      </p>
    </header>
  );
}
