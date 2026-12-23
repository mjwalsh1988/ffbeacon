import { GAME_PLAN_INCLUDES } from "@/lib/membership/copy";

/** What a Game Plan holds, one row per part. */
export function GamePlanIncludes({ draftLine = false }: { draftLine?: boolean }) {
  return (
    <section aria-labelledby="includes-title" className="ss-section mt-10">
      <h2 id="includes-title" className="ss-display text-[32px] text-ink sm:text-[40px]">
        What yours includes
      </h2>
      <ul role="list" className="mt-6 border-t border-line-soft">
        {GAME_PLAN_INCLUDES.map((row) => (
          <li key={row.title} className="border-b border-line-soft py-5 lg:grid lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-10">
            <h3 className="text-lg font-bold text-ink">{row.title}</h3>
            <p className="text-[15px] leading-relaxed text-ink-muted">{row.text}</p>
          </li>
        ))}
      </ul>
      {draftLine && (
        <p className="mt-4 text-sm text-ink-muted">
          In this league it also covers your draft picks and the age of your roster by position.
        </p>
      )}
    </section>
  );
}
