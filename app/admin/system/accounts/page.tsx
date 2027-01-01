import type { Metadata } from "next";
import Link from "next/link";
import { listUnfinishedDeletions, type DeletionRecord } from "@/lib/account-deletion/delete-account";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { Pager } from "@/components/admin/pager";
import { formatEastern, formatEasternDate } from "@/lib/datetime";
import {
  ACCOUNTS_PAGE_SIZE,
  ACCOUNT_TRACKING_STARTED_AT,
  LOGIN_EVENT_RETENTION_DAYS,
  MAX_RANKED_ACCOUNTS,
  listAccountsBySuspicion,
  listRecentLogins,
  listRecentSignups,
  type AccountPage,
  type AccountScope,
  type LoginEventPage,
} from "@/lib/account-tracking/store";
import type { RoleOption } from "@/lib/permissions/role-input";
import { listMemberRoleIds, listRoles } from "@/lib/permissions/roles-store";
import { AccountsTable } from "./accounts-table";
import { BackfillForm } from "./backfill-form";
import { SleeperAccountReset } from "./sleeper-account-reset";
import { LoginEventsTable } from "./login-events-table";
import { OneAccount } from "./one-account";
import { countLabel } from "./labels";

export const metadata: Metadata = { title: "Accounts" };
export const dynamic = "force-dynamic";

const PAGE = "/admin/system/accounts";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type View = "suspicious" | "signups" | "logins";

const VIEWS: Array<{ id: View; label: string; heading: string }> = [
  { id: "suspicious", label: "Most suspicious", heading: "Accounts, most suspicious first" },
  { id: "signups", label: "Recent sign-ups", heading: "Accounts, newest sign-up first" },
  { id: "logins", label: "Recent sign-ins", heading: "Sign-ins, newest first" },
];

/** A link to one view, with or without the accounts from before tracking. */
function viewHref(view: View, older: boolean): string {
  const params = new URLSearchParams();
  if (view !== "suspicious") params.set("view", view);
  // The sign-in list has no such filter, so it never carries the choice.
  if (older && view !== "logins") params.set("older", "1");
  const query = params.toString();
  return query ? `${PAGE}?${query}` : PAGE;
}

const emptyBox = "mt-4 text-sm text-ink-muted";

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string | string[];
    page?: string | string[];
    older?: string | string[];
    account?: string | string[];
  }>;
}) {
  await requireAdmin(PAGE);
  const sp = await searchParams;
  // A link from another admin page opens one account, on its own.
  if (typeof sp.account === "string" && UUID.test(sp.account)) {
    return <OneAccount userId={sp.account} />;
  }
  const requestedView = typeof sp.view === "string" ? sp.view : "";
  const view: View = VIEWS.some((v) => v.id === requestedView)
    ? (requestedView as View)
    : "suspicious";
  const requestedPage = Number(typeof sp.page === "string" ? sp.page : "1");
  const page =
    Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 100_000
      ? requestedPage
      : 1;
  const active = VIEWS.find((v) => v.id === view) ?? VIEWS[0];
  // Accounts from before sign-ups were recorded are left out unless asked for.
  const older = sp.older === "1";
  const scope: AccountScope = older ? "all" : "tracked";
  const trackingStarted = formatEasternDate(ACCOUNT_TRACKING_STARTED_AT);

  const admin = createAdminClient();
  let unfinished: DeletionRecord[] | null = null;
  try {
    unfinished = await listUnfinishedDeletions(admin);
  } catch (err) {
    console.error("[admin/accounts] unfinished deletions read failed", err);
  }
  let accounts: AccountPage | null = null;
  let logins: LoginEventPage | null = null;
  let failed = false;
  try {
    if (view === "logins") logins = await listRecentLogins(admin, page);
    else if (view === "signups") {
      accounts = await listRecentSignups(admin, page, Date.now(), scope);
    } else accounts = await listAccountsBySuspicion(admin, page, Date.now(), scope);
  } catch (err) {
    console.error("[admin/accounts] list failed", err);
    failed = true;
  }

  let roles: { options: RoleOption[]; held: Record<string, string[]> } | null = null;
  if (accounts) {
    try {
      const [all, held] = await Promise.all([
        listRoles(admin),
        listMemberRoleIds(
          admin,
          accounts.entries.map((entry) => entry.record.user_id),
        ),
      ]);
      roles = { options: all.map(({ id, name }) => ({ id, name })), held };
    } catch (err) {
      console.error("[admin/accounts] roles read failed", err);
    }
  }

  const result = accounts ?? logins;
  const extraParams: Record<string, string> = {};
  if (view !== "suspicious") extraParams.view = view;
  if (older && view !== "logins") extraParams.older = "1";

  return (
    <div className="space-y-8">
      <div>
        <p className="ss-kicker">
          System Settings
        </p>
        <h1 className="ss-display text-[clamp(40px,5vw,64px)] mt-2">Accounts</h1>
        <p className="mt-4 max-w-3xl text-sm text-ink-muted">
          What the site saw when each account signed up, how it has used league pages since, and
          the signals that make an account look fake or abusive. The signals are advisory: nothing
          blocks an account because of them. Suspending an account closes league pages and mock
          drafts for it. It stays signed in and the rest of the site works as before. No address is
          stored, only a salted hash of one.
        </p>
      </div>

      <section aria-labelledby="accounts-backfill">
        <h2 id="accounts-backfill" className="ss-display text-[28px] sm:text-[32px]">
          Accounts from before tracking
        </h2>
        <p className="mt-4 max-w-3xl text-sm text-ink-muted">
          An account gets its record when it next signs in or opens a league page. An account with
          no record is not in the lists below, and has no Delete link there. The button creates the
          missing records, from the sign-up date, sign-in method and email domain. Where an account
          signed up from is not known and stays blank.
        </p>
        <div className="mt-3">
          <BackfillForm />
        </div>
      </section>

      <section aria-labelledby="accounts-sleeper">
        <h2 id="accounts-sleeper" className="ss-display text-[28px] sm:text-[32px]">
          Saved Sleeper accounts
        </h2>
        <p className="mt-4 max-w-3xl text-sm text-ink-muted">
          A person may change their saved Sleeper account once every 30 days, and one Sleeper
          account can be saved on one FF Beacon account. Find somebody here to give them their
          change back, or to clear a Sleeper account saved by mistake. Each reset is recorded with
          your account and the time.
        </p>
        <div className="mt-3">
          <SleeperAccountReset />
        </div>
      </section>

      {(unfinished === null || unfinished.length > 0) && (
        <section aria-labelledby="accounts-unfinished">
          <h2 id="accounts-unfinished" className="ss-display text-[28px] sm:text-[32px]">
            Deletions to finish
          </h2>
          {unfinished === null ? (
            <p role="alert" className="mt-4 text-sm text-signal-danger">
              The deletions that did not finish could not be read. Reload the page to try again.
            </p>
          ) : (
            <>
              <p className="mt-4 max-w-3xl text-sm text-ink-muted">
                These started and did not finish. Open one to run it again.
              </p>
              <ul className="mt-3 space-y-2 text-sm">
                {unfinished.map((row) => (
                  <li key={row.accountId}>
                    <Link
                      href={`${PAGE}/${row.accountId}/delete`}
                      className="inline-flex min-h-11 items-center break-all font-mono underline underline-offset-4"
                    >
                      {row.accountId}
                    </Link>
                    <p className="text-ink-muted">
                      {`Started ${formatEastern(row.startedAt)}. Step that failed: ${row.failedStep ?? "not recorded"}.`}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <section aria-labelledby="accounts-list">
        <h2 id="accounts-list" className="ss-display text-[28px] sm:text-[32px]">
          {active.heading}
        </h2>

        <nav aria-label="Account views" className="mt-3">
          <ul role="list" className="flex flex-wrap gap-2">
            {VIEWS.map((v) => {
              const current = v.id === view;
              return (
                <li key={v.id}>
                  <Link
                    href={viewHref(v.id, older)}
                    aria-current={current ? "page" : undefined}
                    className="ss-seg"
                  >
                    {v.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {failed || !result ? (
          <p
            role="alert"
            className="mt-4 text-sm text-signal-danger"
          >
            The account records could not be read. Reload the page to try again.
          </p>
        ) : (
          <>
            {/* A status region: switching view, scope or page changes only the
                query string, so this sentence is what tells a screen reader
                the list under it changed. */}
            <p role="status" className="mt-3 text-sm text-ink-muted">
              {view === "logins"
                ? `${countLabel(result.total, "sign-in", "sign-ins")} in the last ${LOGIN_EVENT_RETENTION_DAYS} days, at most one per account per minute.`
                : older
                  ? `${countLabel(result.total, "account", "accounts")} with a record, including those from before ${trackingStarted}.`
                  : view === "suspicious"
                    ? `${countLabel(result.total, "account", "accounts")} signed up since ${trackingStarted}, plus any older account ${accounts?.truncated ? "among those scored " : ""}with a reason against it.`
                    : `${countLabel(result.total, "account", "accounts")} signed up since ${trackingStarted}.`}{" "}
              Up to {ACCOUNTS_PAGE_SIZE} on a page.
              {accounts?.truncated
                ? ` Only the newest ${MAX_RANKED_ACCOUNTS} accounts are scored in this view.`
                : ""}
            </p>

            {accounts && (older || accounts.hidden > 0) && (
              <p className="mt-2 text-sm">
                <Link
                  href={viewHref(view, !older)}
                  className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2 hover:text-violet-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  {older
                    ? `Show only accounts signed up since ${trackingStarted}`
                    : accounts.truncated
                      ? // Past the scored limit the count would be of the
                        // newest records only, so no number is given.
                        `Also show accounts from before ${trackingStarted}`
                      : `Also show the ${countLabel(accounts.hidden, "account", "accounts")} from before ${trackingStarted}`}
                </Link>
              </p>
            )}

            {accounts &&
              (accounts.entries.length === 0 ? (
                <p className={emptyBox}>
                  {older
                    ? "No account has a record yet. Use the button above to create them."
                    : `No account has signed up since ${trackingStarted}.`}
                </p>
              ) : (
                <AccountsTable
                  entries={accounts.entries}
                  roles={roles}
                  caption={`${active.heading}, ${
                    older ? "all accounts" : `signed up since ${trackingStarted}`
                  }, page ${accounts.page} of ${accounts.totalPages}.`}
                />
              ))}

            {logins &&
              (logins.events.length === 0 ? (
                <p className={emptyBox}>No sign-in has been recorded yet.</p>
              ) : (
                <LoginEventsTable
                  events={logins.events}
                  caption={`${active.heading}, page ${logins.page} of ${logins.totalPages}.`}
                />
              ))}

            <Pager
              basePath={PAGE}
              paramName="page"
              currentPage={result.page}
              totalPages={result.totalPages}
              label={`${active.label} pages`}
              extraParams={Object.keys(extraParams).length > 0 ? extraParams : undefined}
            />
          </>
        )}
      </section>
    </div>
  );
}
