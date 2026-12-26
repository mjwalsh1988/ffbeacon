import type { Route } from "next";
import Link from "next/link";

/** The way to the Beacon Plus sales page from a limit. */
export function GetPlusLink({ className = "" }: { className?: string }) {
  return (
    <Link href={"/plus" as Route} className={`ss-btn ss-btn-violet min-h-11 ${className}`}>
      Get Beacon Plus
    </Link>
  );
}
