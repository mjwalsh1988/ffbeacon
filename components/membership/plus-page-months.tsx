const LETTERS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

/**
 * The 12-month bar beside a plan. Decorative: the access sentence says
 * everything it shows. Cell 0 is the month the season starts in.
 */
export function PlanMonths({ covered, firstMonth }: { covered: number[]; firstMonth: number }) {
  return (
    <div aria-hidden="true" className="mt-4 grid max-w-md grid-cols-12 gap-0.5">
      {Array.from({ length: 12 }, (_, i) => (
        <div key={i} className="text-center">
          <div
            data-covered={covered.includes(i)}
            className={`h-3 ${covered.includes(i) ? "bg-ink" : "border border-line-soft"}`}
          />
          <span className="ss-label text-ink-subtle">{LETTERS[(firstMonth - 1 + i) % 12]}</span>
        </div>
      ))}
    </div>
  );
}
