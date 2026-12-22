import Link from "next/link";

/** Said once on an orders page a suspended account still opens. */
export function SuspendedOrderNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-6 flex min-h-11 flex-wrap items-center gap-x-1 border-l-2 border-signal-danger pl-3 text-[15px] text-ink">
      {children}
      <Link
        href="/contact"
        prefetch={false}
        className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Contact support
      </Link>
    </p>
  );
}
