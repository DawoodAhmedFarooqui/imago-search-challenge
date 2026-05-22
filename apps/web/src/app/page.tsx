import { SearchClient } from "@/components/SearchClient";

export default function Page() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:py-10">
      <header className="mb-6 sm:mb-8">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">IMAGO Search</h1>
        <p className="mt-1 text-sm text-ink-600">
          Lightweight in-memory BM25 over messy media metadata. Type a name, filter by credit/restrictions/year, or use the
          DSL: <code className="font-mono text-xs">credit:&quot;teutopress&quot; from:1995 to:1999 jackson</code>
        </p>
      </header>
      <SearchClient />
    </main>
  );
}
