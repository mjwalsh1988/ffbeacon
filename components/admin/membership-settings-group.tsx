/** One headed group of membership settings. */
export function MembershipSettingsGroup({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="ss-rule-section min-w-0 pt-4">
      {/* Floated so the legend sits inside the rule instead of breaking it. */}
      <legend className="float-left w-full">
        <h2 className="ss-display text-[clamp(22px,2.5vw,28px)]">{title}</h2>
      </legend>
      <p className="clear-left max-w-2xl pt-2 text-sm text-ink-muted">{intro}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}
