/**
 * Status pill for a cron run. Presentational and server-safe (no client hooks).
 * Color is reinforced by the text label and an aria-label so status is never
 * conveyed by color alone.
 */

type Variant = {
  label: string;
  className: string;
};

const VARIANTS: Record<string, Variant> = {
  success: {
    label: "Success",
    className: "ss-tag-ink",
  },
  error: {
    label: "Error",
    className: "ss-tag-flare",
  },
  running: {
    label: "Running",
    className: "ss-tag-lamp",
  },
  skipped: {
    label: "Skipped",
    className: "ss-tag-violet",
  },
  none: {
    label: "No runs yet",
    className: "ss-tag-dashed",
  },
  unread: {
    label: "Could not be read",
    className: "ss-tag-flare",
  },
};

export function CronStatusBadge({ status }: { status: string }) {
  const variant = VARIANTS[status] ?? VARIANTS.none;
  return (
    <span
      className={`ss-tag inline-flex items-center gap-1.5 ${variant.className}`}
      aria-label={`Status: ${variant.label}`}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 bg-current" />
      {variant.label}
    </span>
  );
}
