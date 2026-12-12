/**
 * The loading sheet: the known words, and rules where the rows will land. One
 * status sentence for a screen reader; the flat wash blocks are decoration.
 */

export function OrderSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" className="overflow-hidden border-t-3 border-line">
      <p role="status" className="px-5 pt-7 text-sm text-ink-muted sm:px-8">
        {label}
      </p>
      <div aria-hidden="true" className="px-5 pb-8 pt-4 sm:px-8">
        <div className="h-8 w-56 max-w-full bg-wash" />
        <div className="mt-3 h-4 w-80 max-w-full bg-wash" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="mt-6 border-t border-line pt-6">
            <div className="h-4 w-32 bg-wash" />
            <div className="mt-3 h-4 w-full bg-wash" />
            <div className="mt-2 h-4 w-3/4 bg-wash" />
          </div>
        ))}
      </div>
    </div>
  );
}
