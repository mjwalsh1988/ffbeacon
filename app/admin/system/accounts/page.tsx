import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { Pager } from "@/components/admin/pager";
import {
  ACCOUNTS_PAGE_SIZE,
  LOGIN_EVENT_RETENTION_DAYS,
  MAX_RANKED_ACCOUNTS,
  listAccountsBySuspicion,
  listRecentLogins,
  listRecentSignups,
  type AccountPage,
  type LoginEventPage,
} from "@/lib/account-tracking/store";
import { AccountsTable } from "./accounts-table";
import { BackfillForm } from "./backfill-form";
import { LoginEventsTable } from "./login-events-table";
import { countLabel } from "./labels";

export const metadata: Metadata = { title: "Accounts" };
export const dynamic = "force-dynamic";

const PAGE = "/admin/system/accounts";

type View = "suspicious" | "signups" | "logins";

const VIEWS: Array<{ id: View; label: string; heading: string }> = [
  { id: "suspicious", label: "Most suspicious", heading: "Accounts, most suspicious first" },
  { id: "signups", label: "Recent sign-ups", heading: "Accounts, newest sign-up first" },
  { id: "logins", label: "Recent sign-ins", heading: "Sign-ins, newest first" },
];

function viewHref(view: View): string {
  return view === "suspicious" ? PAGE : `${PAGE}?view=${view}`;
}

const emptyBox = "mt-4 rounded-card border border-line bg-surface/40 p-6 text-sm text-ink-muted";

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[]; page?: string | string[] }>;
}) {
  await requireAdmin(PAGE);
  const sp = await searchParams;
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

  const admin = createAdminClient();
  let accounts: AccountPage | null = null;
  let logins: LoginEventPage | null = null;
  let failed = false;
  try {
    if (view === "logins") logins = await listRecentLogins(admin, page);
    else if (view === "signups") accounts = await listRecentSignups(admin, page, Date.now());
    else accounts = await listAccountsBySuspicion(admin, page, Date.now());
  } catch (err) {
    console.error("[admin/accounts] list failed", err);
    failed = true;
  }

  const result = accounts ?? logins;
  const extraParams = view === "suspicious" ? undefined : { view };

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-cyan">
          System Settings
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Accounts</h1>
        <p className="mt-2 max-w-3xl text-sm text-ink-muted">
          What the site saw when each account signed up, how it has used league pages since, and
          the signals that make an account look fake or abusive. The signals are advisory: nothing
          blocks an account because of them. Suspending an account closes league pages for it and
          nothing else. It stays signed in and the rest of the site works as before. No address is
          stored, only a salted hash of one.
        </p>
      </div>

      <section aria-labelledby="accounts-backfill">
        <h2 id="accounts-backfill" className="text-lg font-semibold tracking-tight text-ink">
          Accounts from before tracking
        </h2>
        <p className="mt-2 max-w-3xl text-sm text-ink-muted">
          An account gets its record when it next signs in or opens a league page. This creates the
          record for every account that has none yet, from its sign-up date, sign-in method and
          email domain. Where it signed up from is not known and stays blank.
        </p>
        <div className="mt-3">
          <BackfillForm />
        </div>
      </section>

      <section aria-labelledby="accounts-list">
        <h2 id="accounts-list" className="text-lg font-semibold tracking-tight text-ink">
          {active.heading}
        </h2>

        <nav aria-label="Account views" className="mt-3">
          <ul role="list" className="flex flex-wrap gap-2">
            {VIEWS.map((v) => {
              const current = v.id === view;
              return (
                <li key={v.id}>
                  <Link
                    href={viewHref(v.id)}
                    aria-current={current ? "page" : undefined}
                    className={`inline-flex min-h-11 items-center rounded-card border px-4 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan ${
                      current
                        ? "border-brand-cyan text-brand-cyan"
                        : "border-line text-ink-muted hover:border-brand-cyan/60 hover:text-ink"
                    }`}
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
            className="mt-4 rounded-card border border-signal-danger/40 bg-signal-danger/10 px-3 py-2 text-sm text-signal-danger"
          >
            The account records could not be read. Reload the page to try again.
          </p>
        ) : (
          <>
            <p className="mt-3 text-sm text-ink-muted">
              {view === "logins"
                ? `${countLabel(result.total, "sign-in", "sign-ins")} in the last ${LOGIN_EVENT_RETENTION_DAYS} days, at most one per account per minute.`
                : `${countLabel(result.total, "account", "accounts")} with a record.`}{" "}
              Up to {ACCOUNTS_PAGE_SIZE} on a page.
              {accounts?.truncated
                ? ` Only the newest ${MAX_RANKED_ACCOUNTS} accounts are scored in this view.`
                : ""}
            </p>

            {accounts &&
              (accounts.entries.length === 0 ? (
                <p className={emptyBox}>
                  No account has a record yet. Use the button above to create them.
                </p>
              ) : (
                <AccountsTable
                  entries={accounts.entries}
                  caption={`${active.heading}, page ${accounts.page} of ${accounts.totalPages}.`}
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
              extraParams={extraParams}
            />
          </>
        )}
      </section>
    </div>
  );
}
