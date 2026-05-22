"use client";

export function Loading() {
  return (
    <div role="status" aria-live="polite" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="animate-pulse rounded-xl border border-ink-200 bg-white p-4">
          <div className="h-3 w-20 rounded bg-ink-100" />
          <div className="mt-2 h-4 w-40 rounded bg-ink-100" />
          <div className="mt-3 h-3 w-full rounded bg-ink-100" />
          <div className="mt-1 h-3 w-2/3 rounded bg-ink-100" />
        </div>
      ))}
      <span className="sr-only">Loading results…</span>
    </div>
  );
}

export function Empty() {
  return (
    <div className="rounded-xl border border-dashed border-ink-200 bg-white p-10 text-center">
      <p className="text-sm font-medium text-ink-900">No results match those filters.</p>
      <p className="mt-1 text-xs text-ink-600">Try removing a filter or broadening the search term.</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900">
      <p className="font-medium">Search request failed.</p>
      <p className="mt-1 font-mono text-xs">{message}</p>
      <button
        onClick={onRetry}
        className="mt-3 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-red-100"
      >
        Retry
      </button>
    </div>
  );
}
