"use client";

/**
 * The fields of one role, for creating it or editing it. The result is
 * announced through a polite status region, or handed to `onGone` when the
 * role no longer exists and this form is about to leave the page. A system role
 * shows its short code as text with the reason, since it cannot change.
 */

import { useId, useState, useTransition } from "react";
import { BADGE_STYLES, type BadgeStyle } from "@/lib/permissions/badge-styles";
import { PERMISSIONS } from "@/lib/permissions/keys";
import {
  ROLE_BADGE_LABEL_MAX,
  ROLE_DESCRIPTION_MAX,
  ROLE_NAME_MAX,
  ROLE_SLUG_MAX,
  ROLE_SORT_MAX,
  type RoleSummary,
} from "@/lib/permissions/role-input";
import { createRoleAction, updateRoleAction } from "./actions";

const STYLE_NAMES: Record<BadgeStyle, string> = {
  mark_full: "FF Beacon mark, full color",
  mark_outline: "FF Beacon mark, outline",
  tag_violet: "Text tag, violet",
  tag_lamp: "Text tag, lamp yellow",
  tag_flare: "Text tag, flare red",
  tag_outline: "Text tag, outline",
};

const GROUPS = [...new Set(PERMISSIONS.map((p) => p.group))];

const inputCls = "ss-field mt-1 w-full";
const hintCls = "mt-1 text-xs text-ink-muted";

function blank(): Fields {
  return {
    slug: "",
    name: "",
    description: "",
    badgeStyle: "tag_outline",
    badgeLabel: "",
    sortOrder: "100",
    permissions: [],
  };
}

interface Fields {
  slug: string;
  name: string;
  description: string;
  badgeStyle: string;
  badgeLabel: string;
  sortOrder: string;
  permissions: string[];
}

export function RoleForm({
  role,
  onGone,
}: {
  role?: RoleSummary;
  onGone?: (message: string) => void;
}) {
  const id = useId();
  const [fields, setFields] = useState<Fields>(() =>
    role ? { ...role, sortOrder: String(role.sortOrder) } : blank(),
  );
  const [status, setStatus] = useState({ text: "", failed: false });
  const [pending, startTransition] = useTransition();
  const system = role?.isSystem === true;

  const set = (change: Partial<Fields>) =>
    setFields((now) => ({ ...now, ...change }));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setStatus({ text: "", failed: false });
    const input = {
      slug: fields.slug,
      name: fields.name,
      description: fields.description,
      badgeStyle: fields.badgeStyle,
      badgeLabel: fields.badgeLabel,
      sortOrder:
        fields.sortOrder.trim() === "" ? null : Number(fields.sortOrder),
      // A stored key that is no longer listed has no checkbox, so it is left out.
      permissions: PERMISSIONS.map((p) => p.key).filter((key) =>
        fields.permissions.includes(key),
      ),
    };
    startTransition(async () => {
      try {
        const result = role
          ? await updateRoleAction(role.id, input)
          : await createRoleAction(input);
        if (!result.ok) {
          if (role && result.stale && onGone) {
            onGone(`Could not save ${role.name}. ${result.error}`);
            return;
          }
          setStatus({ text: `Could not save. ${result.error}`, failed: true });
          return;
        }
        if (!role) setFields(blank());
        setStatus({
          text: role
            ? `Saved ${input.name.trim()}.`
            : `Created ${input.name.trim()}.`,
          failed: false,
        });
      } catch {
        setStatus({ text: "Could not save. Try again.", failed: true });
      }
    });
  }

  return (
    <form
      method="post"
      onSubmit={submit}
      aria-label={role ? `Edit the ${role.name} role` : "New role"}
      className="max-w-2xl space-y-4"
    >
      <div>
        <label htmlFor={`${id}-name`} className="ss-field-label">
          Role name
        </label>
        <input
          id={`${id}-name`}
          type="text"
          required
          autoComplete="off"
          maxLength={ROLE_NAME_MAX}
          value={fields.name}
          onChange={(e) => set({ name: e.target.value })}
          className={inputCls}
        />
      </div>

      {system ? (
        <p className="text-sm text-ink-muted">
          {`Short code: ${fields.slug}. This role ships with the site, so its short code cannot change.`}
        </p>
      ) : (
        <div>
          <label htmlFor={`${id}-slug`} className="ss-field-label">
            Short code
          </label>
          <input
            id={`${id}-slug`}
            type="text"
            required
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={ROLE_SLUG_MAX}
            value={fields.slug}
            onChange={(e) => set({ slug: e.target.value })}
            aria-describedby={`${id}-slug-help`}
            className={inputCls}
          />
          <p id={`${id}-slug-help`} className={hintCls}>
            A fixed name the site uses for this role. Lowercase letters, numbers
            and hyphens, such as draft-helper.
          </p>
        </div>
      )}

      <div>
        <label htmlFor={`${id}-description`} className="ss-field-label">
          Description
        </label>
        <input
          id={`${id}-description`}
          type="text"
          autoComplete="off"
          maxLength={ROLE_DESCRIPTION_MAX}
          value={fields.description}
          onChange={(e) => set({ description: e.target.value })}
          className={inputCls}
        />
      </div>

      <div>
        <label htmlFor={`${id}-style`} className="ss-field-label">
          Badge style
        </label>
        <select
          id={`${id}-style`}
          value={fields.badgeStyle}
          onChange={(e) => set({ badgeStyle: e.target.value })}
          aria-describedby={`${id}-style-help`}
          className={inputCls}
        >
          {BADGE_STYLES.map((style) => (
            <option key={style} value={style}>
              {STYLE_NAMES[style]}
            </option>
          ))}
        </select>
        <p id={`${id}-style-help`} className={hintCls}>
          The badge shows only when the badge permission below is ticked.
        </p>
      </div>

      <div>
        <label htmlFor={`${id}-label`} className="ss-field-label">
          Badge text
        </label>
        <input
          id={`${id}-label`}
          type="text"
          required
          autoComplete="off"
          maxLength={ROLE_BADGE_LABEL_MAX}
          value={fields.badgeLabel}
          onChange={(e) => set({ badgeLabel: e.target.value })}
          className={inputCls}
        />
      </div>

      <div>
        <label htmlFor={`${id}-order`} className="ss-field-label">
          Badge order
        </label>
        <input
          id={`${id}-order`}
          type="number"
          required
          inputMode="numeric"
          min={role?.slug === "admin" ? 0 : 1}
          max={ROLE_SORT_MAX}
          step={1}
          value={fields.sortOrder}
          onChange={(e) => set({ sortOrder: e.target.value })}
          aria-describedby={`${id}-order-help`}
          className={inputCls}
        />
        <p id={`${id}-order-help`} className={hintCls}>
          A member with several roles shows the badge with the lowest number. 0
          is kept for Admin.
        </p>
      </div>

      {GROUPS.map((group) => (
        <fieldset key={group}>
          <legend className="ss-field-label">
            {role
              ? `${group} permissions for ${role.name}`
              : `${group} permissions`}
          </legend>
          {PERMISSIONS.filter((p) => p.group === group).map((permission) => (
            <label
              key={permission.key}
              className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-ink"
            >
              <input
                type="checkbox"
                checked={fields.permissions.includes(permission.key)}
                onChange={(e) =>
                  set({
                    permissions: e.target.checked
                      ? [...fields.permissions, permission.key]
                      : fields.permissions.filter(
                          (key) => key !== permission.key,
                        ),
                  })
                }
                className="h-5 w-5 shrink-0 accent-violet"
              />
              {permission.description}
            </label>
          ))}
        </fieldset>
      ))}

      <button
        type="submit"
        aria-disabled={pending || undefined}
        className="ss-btn min-h-11"
      >
        {role ? "Save changes" : "Create role"}
        {role && <span className="sr-only">{` to ${role.name}`}</span>}
      </button>
      <p
        role="status"
        className={`text-sm ${status.failed ? "text-signal-danger" : "text-ink"}`}
      >
        {pending ? "Saving." : status.text}
      </p>
    </form>
  );
}
