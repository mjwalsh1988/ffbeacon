import type { Route } from "next";
import Link from "next/link";

/** The way to the Beacon Plus sales page from a limit. newTab keeps a live draft or a half filled form open. */
export function GetPlusLink({ className = "", newTab = false }: { className?: string; newTab?: boolean }) {
  return (
    <Link
      href={"/plus" as Route}
      className={`ss-btn ss-btn-violet min-h-11 ${className}`}
      {...(newTab ? { target: "_blank", rel: "noopener" } : {})}
    >
      Get Beacon Plus
      {newTab && <span className="sr-only"> (opens in a new tab)</span>}
    </Link>
  );
}
