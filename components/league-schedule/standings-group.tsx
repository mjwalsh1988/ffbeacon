import type { ReactNode } from "react";

/** A headed group of finishing places. Server component. */
export function StandingsGroup({
  id,
  title,
  band = false,
  listClassName = "mt-3 grid gap-3",
  children,
}: {
  id: string;
  title: string;
  band?: boolean;
  listClassName?: string;
  children: ReactNode;
}) {
  return (
    <div className={band ? "band mt-8 p-4 sm:p-6" : "mt-8"}>
      <h3 id={id} className="ss-display text-2xl text-ink">
        {title}
      </h3>
      <ol role="list" aria-labelledby={id} className={listClassName}>
        {children}
      </ol>
    </div>
  );
}
