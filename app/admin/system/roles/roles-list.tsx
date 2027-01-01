"use client";

/**
 * Every role, with its edit form behind a disclosure and its delete button.
 * Deleting asks first and names how many members hold the role. The result is
 * said by one status region here, since a role's entry can go away: after a
 * delete, or when an edit or delete finds the role already gone. Focus then
 * moves to the list heading.
 */

import { useRef, useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import type { RoleSummary } from "@/lib/permissions/role-input";
import { deleteRoleAction } from "./actions";
import { RoleForm } from "./role-form";

const members = (count: number) =>
  `${count} ${count === 1 ? "member has" : "members have"}`;

export function RolesList({ roles }: { roles: RoleSummary[] }) {
  const [asking, setAsking] = useState<RoleSummary | null>(null);
  const [status, setStatus] = useState({ text: "", failed: false });
  const [pending, startTransition] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  // The dialog can report a double press twice.
  const deletingRef = useRef(false);

  /** Says why something failed after the control used has left the page. */
  function gone(text: string) {
    headingRef.current?.focus();
    setStatus({ text, failed: true });
  }

  function remove(role: RoleSummary) {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setAsking(null);
    setStatus({ text: "", failed: false });
    startTransition(async () => {
      try {
        const result = await deleteRoleAction(role.id, role.memberCount);
        if (!result.ok) {
          if (result.stale) headingRef.current?.focus();
          setStatus({
            text: `Could not delete ${role.name}. ${result.error}`,
            failed: true,
          });
          return;
        }
        // The button goes with the role, so focus moves to the list heading.
        headingRef.current?.focus();
        setStatus({ text: `Deleted ${role.name}.`, failed: false });
      } catch {
        setStatus({
          text: `Could not delete ${role.name}. Try again.`,
          failed: true,
        });
      } finally {
        deletingRef.current = false;
      }
    });
  }

  return (
    <section aria-labelledby="roles-all">
      <h2
        id="roles-all"
        ref={headingRef}
        tabIndex={-1}
        className="ss-display text-[28px] sm:text-[32px]"
      >
        All roles
      </h2>
      <p
        role="status"
        className={`mt-2 text-sm empty:mt-0 ${status.failed ? "text-signal-danger" : "text-ink"}`}
      >
        {pending ? "Deleting." : status.text}
      </p>
      <ul role="list" className="mt-4 space-y-4">
        {roles.map((role) => (
          <li key={role.id} className="border-t border-line-soft pt-4">
            <h3 className="break-words text-base font-semibold text-ink">
              {role.name}
            </h3>
            {role.description && (
              <p className="mt-1 text-sm text-ink-muted">{role.description}</p>
            )}
            <p className="mt-1 text-sm text-ink">
              {`Badge text: ${role.badgeLabel}. ${members(role.memberCount)} this role.`}
            </p>
            <details className="mt-2">
              <summary className="inline-flex min-h-11 cursor-pointer items-center px-1 text-sm font-medium text-accent hover:underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">
                Edit
                <span className="sr-only">{` ${role.name}`}</span>
              </summary>
              <div className="mt-3">
                <RoleForm role={role} onGone={gone} />
              </div>
            </details>
            {role.isSystem ? (
              <p className="mt-2 text-sm text-ink-muted">
                This role ships with the site and cannot be deleted.
              </p>
            ) : (
              <button
                type="button"
                aria-disabled={pending || undefined}
                onClick={() => !pending && setAsking(role)}
                className="ss-btn ss-btn-outline ss-btn-sm mt-2 min-h-11"
              >
                Delete
                <span className="sr-only">{` the ${role.name} role`}</span>
              </button>
            )}
          </li>
        ))}
      </ul>

      {asking && (
        <ConfirmDialog
          title={`Delete the ${asking.name} role?`}
          description={
            asking.memberCount === 0
              ? "No members have this role. This cannot be undone."
              : `${members(asking.memberCount)} this role. Deleting it removes it from ${asking.memberCount === 1 ? "that member" : "them"}. This cannot be undone.`
          }
          confirmLabel="Delete role"
          cancelLabel="Keep role"
          tone="danger"
          focusCancel
          onConfirm={() => remove(asking)}
          onCancel={() => setAsking(null)}
        />
      )}
    </section>
  );
}
