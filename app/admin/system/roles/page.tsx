import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import type { RoleSummary } from "@/lib/permissions/role-input";
import { listRoles } from "@/lib/permissions/roles-store";
import { createAdminClient } from "@/lib/supabase/server";
import { RoleForm } from "./role-form";
import { RolesList } from "./roles-list";

export const metadata: Metadata = { title: "Roles" };
export const dynamic = "force-dynamic";

export default async function RolesPage() {
  await requireAdmin("/admin/system/roles");

  let roles: RoleSummary[] | null = null;
  try {
    roles = await listRoles(createAdminClient());
  } catch (err) {
    console.error("[admin/roles] list failed", err);
  }

  return (
    <div className="space-y-8">
      <div>
        <p className="ss-kicker">System Settings</p>
        <h1 className="ss-display text-[clamp(40px,5vw,64px)] mt-2">Roles</h1>
        <p className="mt-4 max-w-3xl text-sm text-ink-muted">
          A role gives its members a few permissions and can show a badge beside
          their name. No role gives access to the admin area. Add or remove a
          member&apos;s roles on the Accounts page.
        </p>
      </div>

      {roles === null ? (
        <p role="alert" className="text-sm text-signal-danger">
          The roles could not be read. Reload the page to try again.
        </p>
      ) : (
        <RolesList roles={roles} />
      )}

      <section aria-labelledby="roles-new">
        <h2 id="roles-new" className="ss-display text-[28px] sm:text-[32px]">
          New role
        </h2>
        <div className="mt-4">
          <RoleForm />
        </div>
      </section>
    </div>
  );
}
