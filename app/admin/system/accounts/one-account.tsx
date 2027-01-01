import Link from "next/link";
import { isDisposableEmailDomain } from "@/lib/account-tracking/email-domain";
import { loadAccountEmails, type AccountEntry } from "@/lib/account-tracking/store";
import { suspicionOf } from "@/lib/account-tracking/suspicion";
import type { RoleOption } from "@/lib/permissions/role-input";
import { listMemberRoleIds, listRoles } from "@/lib/permissions/roles-store";
import { createAdminClient } from "@/lib/supabase/server";
import { AccountsTable } from "./accounts-table";

type Admin = ReturnType<typeof createAdminClient>;

/** Null when the account has no record. Throws on a failed read. */
async function readEntry(admin: Admin, userId: string): Promise<AccountEntry | null> {
  const { data, error } = await admin.from("account_signup_records").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`could not read the account record: ${error.message}`);
  if (!data) return null;
  const { league_ids_seen: _unshown, ...record } = data;
  if (record.email_disposable === null && record.email_domain) {
    record.email_disposable = isDisposableEmailDomain(record.email_domain);
  }
  const emails = await loadAccountEmails(admin, [userId]);
  return { record, email: emails.get(userId) ?? null, suspicion: suspicionOf(record, Date.now()) };
}

async function readRoles(admin: Admin, userId: string) {
  try {
    const [all, held] = await Promise.all([listRoles(admin), listMemberRoleIds(admin, [userId])]);
    const options: RoleOption[] = all.map(({ id, name }) => ({ id, name }));
    return { options, held };
  } catch (err) {
    console.error("[admin/accounts] roles read failed", err);
    return null;
  }
}

/** The accounts page narrowed to one account. The page has already passed requireAdmin. */
export async function OneAccount({ userId }: { userId: string }) {
  const admin = createAdminClient();
  let entry: AccountEntry | null = null;
  let failed = false;
  try {
    entry = await readEntry(admin, userId);
  } catch (err) {
    console.error("[admin/accounts] one account read failed", err);
    failed = true;
  }
  const roles = entry ? await readRoles(admin, userId) : null;

  return (
    <div>
      <p className="ss-kicker">System Settings</p>
      <h1 className="ss-display mt-2 text-[clamp(40px,5vw,64px)]">Accounts</h1>
      <p className="mt-2 text-sm">
        <Link href="/admin/system/accounts" className="inline-flex min-h-11 items-center underline underline-offset-4">
          Show all accounts
        </Link>
      </p>
      <h2 className="ss-display mt-6 text-[28px] sm:text-[32px]">One account</h2>
      {failed ? (
        <p role="alert" className="mt-4 text-sm text-signal-danger">
          The account record could not be read. Reload the page to try again.
        </p>
      ) : entry ? (
        <div className="mt-4">
          <AccountsTable entries={[entry]} roles={roles} caption="One account" />
        </div>
      ) : (
        <p className="mt-4 max-w-3xl text-sm text-ink-muted">
          This account has no record, so there is nothing to show here. The button that creates missing
          records is on the full accounts page.
        </p>
      )}
    </div>
  );
}
