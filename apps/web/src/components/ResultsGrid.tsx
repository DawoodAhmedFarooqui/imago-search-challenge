"use client";

import type { SearchResultItem } from "@imago/shared";

interface Props {
  items: SearchResultItem[];
}

export function ResultsGrid({ items }: Props) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {items.map((item) => (
        <ResultCard key={item.id} item={item} />
      ))}
    </ul>
  );
}

function ResultCard({ item }: { item: SearchResultItem }) {
  const isUnknownDate = !item.datumIso || item.datum.startsWith("01.01.1900");
  return (
    <li className="group rounded-xl border border-ink-200 bg-white p-4 shadow-sm transition hover:border-ink-400">
      <div className="flex items-start justify-between gap-3">
        <div className="font-mono text-xs text-ink-600">#{item.bildnummer}</div>
        <div className="text-xs text-ink-400">
          {isUnknownDate ? "date unknown" : item.datumIso}
        </div>
      </div>
      <div className="mt-1 text-sm font-medium text-ink-900">{item.fotografen}</div>
      <p
        className="mt-2 text-sm text-ink-600 leading-relaxed [&_mark]:bg-yellow-200"
        dangerouslySetInnerHTML={{ __html: item.snippet }}
      />
      {item.restrictions.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">
          {item.restrictions.slice(0, 6).map((r) => (
            <span
              key={r}
              className="rounded-md border border-ink-200 bg-ink-50 px-1.5 py-0.5 font-mono text-[10px] text-ink-600"
            >
              {r}
            </span>
          ))}
        </div>
      )}
      <div className="mt-3 flex items-center justify-between text-[10px] text-ink-400">
        <span>
          {item.breite}×{item.hoehe}
        </span>
        <span title="BM25 relevance">score {item.score.toFixed(2)}</span>
      </div>
    </li>
  );
}
