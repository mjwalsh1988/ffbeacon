import Link from "next/link";

/**
 * A GET form, so a search is a URL and works with no JavaScript. Display names are
 * not searched: they are derived at render and stored nowhere.
 */
export function OrderSearch({ query }: { query: string }) {
  return (
    <form action="/admin/orders" method="get" role="search" className="max-w-xl">
      <label htmlFor="order-search" className="block text-sm font-semibold text-ink">
        Find an order
      </label>
      <p id="order-search-hint" className="mt-0.5 text-xs text-ink-muted">
        Order number, or part of an email address
      </p>
      <div className="mt-1 flex flex-wrap gap-2">
        <input
          id="order-search"
          name="q"
          type="search"
          defaultValue={query}
          maxLength={120}
          aria-describedby="order-search-hint"
          className="ss-field min-w-0 flex-1"
        />
        <button
          type="submit"
          className="ss-btn ss-btn-outline ss-btn-sm"
        >
          Search
        </button>
        {query && (
          <Link
            href="/admin/orders"
            className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-ink-muted underline underline-offset-2 hover:text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Clear
          </Link>
        )}
      </div>
    </form>
  );
}
