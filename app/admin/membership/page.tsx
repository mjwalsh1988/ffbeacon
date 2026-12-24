import type { Metadata, Route } from "next";
import Link from "next/link";
import { MembershipGrantForm } from "@/components/admin/membership-grant-form";
import { membershipSeasonOptions } from "@/components/admin/membership-season-options";
import { ADMIN_FIELD, ADMIN_LABEL, ADMIN_PRIMARY, ORDER_HEADING_ID } from "@/components/admin/order-action";
import { Pager } from "@/components/admin/pager";
import { RULED } from "@/components/league-blueprint/sheet";
import { requireAdmin } from "@/lib/admin-auth";
import { formatMoney } from "@/lib/commerce/constants";
import { lookupCustomers } from "@/lib/commerce/customers";
import { formatEastern } from "@/lib/datetime";
import {
  findAccountByEmail,
  loadMembers,
  MEMBER_STATE_LABELS,
  MEMBER_STATES,
  PLAN_LABELS,
  type MemberSummary,
} from "@/lib/membership/admin";
import { loadMembershipSettingsStrict } from "@/lib/membership/settings";
import type { PeriodPlan } from "@/lib/membership/types";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Members" };

const PAGE_SIZE = 50;
const PLANS = Object.keys(PLAN_LABELS) as PeriodPlan[];

function renewalWords({ renewal }: MemberSummary): string {
  if (!renewal) return "No renewal";
  const when = renewal.current_period_end
    ? formatEastern(renewal.current_period_end)
    : "date not set";
  if (renewal.status === "past_due") return "Card declined, being retried";
  if (renewal.cancel_at_period_end) return `Renewal off, ends ${when}`;
  if (renewal.status === "pending") return `Renewal being set up for ${when}`;
  return `Next charge ${formatMoney(renewal.renewal_amount_cents)} on ${when}`;
}

export default async function AdminMembersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; state?: string; plan?: string; page?: string }>;
}) {
  await requireAdmin("/admin/membership");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 254);
  const state = MEMBER_STATES.find((s) => s === sp.state);
  const plan = PLANS.find((p) => p === sp.plan);

  const admin = createAdminClient();
  const now = new Date();
  const [all, settings, found] = await Promise.all([
    loadMembers(admin, now),
    loadMembershipSettingsStrict(admin),
    q ? findAccountByEmail(admin, q) : null,
  ]);

  const rows = all.filter(
    (member) =>
      (!found || (found.ok && member.userId === found.userId)) &&
      (!state || member.states.includes(state)) &&
      (!plan || member.plan === plan),
  );
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(totalPages, Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1));
  const shown = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const customers = await lookupCustomers(
    admin,
    shown.map((row) => row.userId),
  );

  let summary = `${rows.length} ${rows.length === 1 ? "member" : "members"}`;
  if (found && !found.ok) summary = found.error;

  const extraParams: Record<string, string> = {};
  if (q) extraParams.q = q;
  if (state) extraParams.state = state;
  if (plan) extraParams.plan = plan;

  return (
    <div>
      <p className="ss-kicker">Membership</p>
      <h1
        id={ORDER_HEADING_ID}
        tabIndex={-1}
        className="ss-display mt-1 text-[clamp(40px,5vw,64px)]"
      >
        Members
      </h1>
      <p className="mt-4 max-w-2xl text-sm text-ink-muted">
        Everyone who has had Beacon Plus access. Times are Eastern.
      </p>

      <form
        method="get"
        role="search"
        aria-label="Find members"
        className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
      >
        <div>
          <label htmlFor="member-q" className={ADMIN_LABEL}>
            Account email, exact
          </label>
          <input
            id="member-q"
            name="q"
            type="email"
            defaultValue={q}
            autoComplete="off"
            className={`${ADMIN_FIELD} min-h-11`}
          />
        </div>
        <div>
          <label htmlFor="member-state" className={ADMIN_LABEL}>
            State
          </label>
          <select
            id="member-state"
            name="state"
            defaultValue={state ?? ""}
            className={`${ADMIN_FIELD} min-h-11`}
          >
            <option value="">Any state</option>
            {MEMBER_STATES.map((key) => (
              <option key={key} value={key}>
                {MEMBER_STATE_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="member-plan" className={ADMIN_LABEL}>
            Plan
          </label>
          <select
            id="member-plan"
            name="plan"
            defaultValue={plan ?? ""}
            className={`${ADMIN_FIELD} min-h-11`}
          >
            <option value="">Any plan</option>
            {PLANS.map((key) => (
              <option key={key} value={key}>
                {PLAN_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={ADMIN_PRIMARY}>
          Show members
        </button>
      </form>

      <p role="status" className="mt-6 text-sm text-ink-muted">
        {summary}
      </p>
      {found?.ok && (
        <p className="mt-2">
          <Link
            href={`/admin/membership/${found.userId}` as Route}
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            Open the account page for {q}
          </Link>
        </p>
      )}

      {shown.length > 0 && (
        <ul role="list" className={`${RULED} mt-2`}>
          {shown.map((member) => {
            const email = customers.get(member.userId)?.email ?? "Email could not be read";
            return (
              <li key={member.userId} className="grid gap-x-4 gap-y-1 py-3 lg:grid-cols-4">
                <Link
                  href={`/admin/membership/${member.userId}` as Route}
                  className="inline-flex min-h-11 items-center break-all font-semibold underline underline-offset-4"
                >
                  {email}
                </Link>
                <p className="text-sm">
                  {member.plan ? PLAN_LABELS[member.plan] : "No plan"}
                  <span className="block text-ink-muted">
                    {member.states.map((s) => MEMBER_STATE_LABELS[s]).join(", ") || "Starts later"}
                  </span>
                </p>
                <p className="text-sm">
                  {member.window
                    ? `Access ${formatEastern(member.window.startsAt)} to ${formatEastern(member.window.endsAt)}`
                    : "No access window"}
                </p>
                <p className="text-sm">{renewalWords(member)}</p>
              </li>
            );
          })}
        </ul>
      )}
      <Pager
        basePath="/admin/membership"
        paramName="page"
        currentPage={page}
        totalPages={totalPages}
        label="Members pages"
        extraParams={extraParams}
      />

      <section aria-labelledby="grant-heading" className="ss-rule-section mt-10 pt-4">
        <h2 id="grant-heading" className="ss-display text-[32px]">
          Grant free access
        </h2>
        <MembershipGrantForm seasons={membershipSeasonOptions(now, settings)} />
      </section>
    </div>
  );
}
