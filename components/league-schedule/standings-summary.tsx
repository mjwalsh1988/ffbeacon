/** The headline figures while the playoffs run. Server component. */
export function StandingsSummary({
  locked,
  total,
  contenders,
  gamesLeft,
}: {
  locked: number;
  total: number;
  contenders: number;
  gamesLeft: number | null | undefined;
}) {
  const figures = [
    { label: "Places locked", value: `${locked} of ${total}` },
    ...(contenders > 0 ? [{ label: "Can still win the title", value: String(contenders) }] : []),
    ...(gamesLeft === null || gamesLeft === undefined
      ? []
      : [{ label: "Playoff games left", value: String(gamesLeft) }]),
  ];
  return (
    <dl
      className={`band grid grid-cols-2 gap-x-6 gap-y-5 p-5 max-sm:[&>div:first-child]:col-span-2 sm:p-8 ${figures.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
      {figures.map((figure) => (
        <div key={figure.label} className="flex min-w-0 flex-col">
          <dt className="ss-label font-semibold text-ink-subtle">{figure.label}</dt>
          <dd className="ss-display mt-auto pt-1 text-[clamp(40px,6vw,72px)] text-ink">{figure.value}</dd>
        </div>
      ))}
    </dl>
  );
}
