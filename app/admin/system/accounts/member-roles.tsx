"use client";

/**
 * One account's roles: what it holds, a button to remove each, and a labeled
 * list to add another. Every button and the list name the account. The result
 * is announced through a polite status region. When the role or grant is not as
 * shown, focus moves to the heading, since the control used may be gone.
 */

import { useId, useRef, useState, useTransition } from "react";
import type { RoleOption } from "@/lib/permissions/role-input";
import { setMemberRoleAction } from "./role-actions";

export function MemberRoles({
  userId,
  accountName,
  options,
  heldIds,
}: {
  userId: string;
  accountName: string;
  /** Every role, in badge order. */
  options: RoleOption[];
  heldIds: string[];
}) {
  const id = useId();
  const [choice, setChoice] = useState("");
  const [status, setStatus] = useState({ text: "", failed: false });
  const [pending, startTransition] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const held = options.filter((role) => heldIds.includes(role.id));
  const open = options.filter((role) => !heldIds.includes(role.id));

  function change(role: RoleOption, grant: boolean) {
    if (pending) return;
    setStatus({ text: "", failed: false });
    startTransition(async () => {
      try {
        const result = await setMemberRoleAction({
          userId,
          roleId: role.id,
          grant,
        });
        if (!result.ok) {
          if (result.stale) {
            setChoice("");
            headingRef.current?.focus();
          }
          setStatus({ text: `Could not save. ${result.error}`, failed: true });
          return;
        }
        setChoice("");
        // The control just used can go with the change, so focus moves here.
        headingRef.current?.focus();
        setStatus({
          text: grant
            ? `Added the ${role.name} role to ${accountName}.`
            : `Removed the ${role.name} role from ${accountName}.`,
          failed: false,
        });
      } catch {
        setStatus({ text: "Could not save. Try again.", failed: true });
      }
    });
  }

  return (
    <div>
      <h4
        ref={headingRef}
        tabIndex={-1}
        className="text-xs font-medium uppercase tracking-wide text-ink-subtle"
      >
        Roles<span className="sr-only">{` for ${accountName}`}</span>
      </h4>
      {held.length === 0 ? (
        <p className="mt-1 text-sm text-ink-muted">No roles.</p>
      ) : (
        <ul role="list" className="mt-1 space-y-1">
          {held.map((role) => (
            <li
              key={role.id}
              className="flex flex-wrap items-center gap-3 text-sm text-ink"
            >
              <span>{role.name}</span>
              <button
                type="button"
                aria-disabled={pending || undefined}
                onClick={() => change(role, false)}
                className="ss-btn ss-btn-outline ss-btn-sm min-h-11"
              >
                Remove
                <span className="sr-only">{` the ${role.name} role from ${accountName}`}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open.length > 0 && (
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            const role = open.find((r) => r.id === choice);
            if (role) change(role, true);
            else setStatus({ text: "Choose a role to add.", failed: true });
          }}
          className="mt-2"
        >
          <label
            htmlFor={`${id}-role`}
            className="block text-xs font-medium text-ink-muted"
          >
            Add a role to <span className="break-all">{accountName}</span>
          </label>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <select
              id={`${id}-role`}
              value={choice}
              onChange={(e) => setChoice(e.target.value)}
              className="ss-field min-w-40"
            >
              <option value="">Choose a role</option>
              {open.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              aria-disabled={pending || undefined}
              className="ss-btn ss-btn-outline ss-btn-sm min-h-11"
            >
              Add role
              <span className="sr-only">{` to ${accountName}`}</span>
            </button>
          </div>
        </form>
      )}
      <p
        role="status"
        className={`mt-1 text-xs ${status.failed ? "text-signal-danger" : "text-ink-muted"}`}
      >
        {pending ? "Saving." : status.text}
      </p>
    </div>
  );
}
