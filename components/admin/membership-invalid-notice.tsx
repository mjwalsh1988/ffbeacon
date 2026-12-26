import {
  FIELD_LABELS,
  FLAG_FIELDS,
  type FieldErrors,
} from "@/app/admin/membership/settings/form-model";

/** Which saved membership settings have to be fixed, in words. */
export function MembershipInvalidNotice({ errors }: { errors: FieldErrors }) {
  const fields = Object.keys(errors);
  return (
    <div role="alert" className="mt-4 max-w-2xl text-ink">
      <p className="font-bold text-flare-ink">
        The saved membership settings are not valid. Every box shows what is saved, and a switch
        whose saved value is not on or off shows off. Fix what is listed here and save. Until then
        the site may treat memberships as not on sale.
      </p>
      {fields.length > 0 && (
        <ul className="mt-2 list-disc pl-5 text-sm">
          {fields.map((field) => (
            <li key={field}>
              {FIELD_LABELS[field] ?? field}
              {/* A box carries its own message; a switch has nowhere else to say it. */}
              {FLAG_FIELDS.includes(field) && `: ${errors[field]}`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
