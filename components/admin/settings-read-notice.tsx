import { SETTINGS_INVALID, SETTINGS_UNREAD } from "@/lib/admin-settings-row";

/** Why an admin settings form is missing, or why it shows the defaults. */
export function SettingsReadNotice({ kind }: { kind: "unread" | "invalid" }) {
  return (
    <p role="alert" className="mt-4 max-w-2xl font-bold text-flare-ink">
      {kind === "unread" ? SETTINGS_UNREAD : SETTINGS_INVALID}
    </p>
  );
}
