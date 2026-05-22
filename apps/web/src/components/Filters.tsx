"use client";

import type { FacetResponse } from "@imago/shared";

interface UIState {
  q: string;
  credit: string;
  dateFrom: string;
  dateTo: string;
  restrictions: string[];
  sort: "relevance" | "datum";
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
}

interface Props {
  state: UIState;
  facets: FacetResponse | null;
  onChange: <K extends keyof UIState>(key: K, val: UIState[K]) => void;
  onToggleRestriction: (tag: string) => void;
  onClear: () => void;
  hasActiveFilters: boolean;
}

export function Filters({ state, facets, onChange, onToggleRestriction }: Props) {
  return (
    <div className="space-y-5 rounded-xl border border-ink-200 bg-white p-4 text-sm shadow-sm">
      <fieldset>
        <legend className="mb-2 block font-medium text-ink-900">Credit</legend>
        <input
          type="text"
          list="credit-list"
          value={state.credit}
          onChange={(e) => onChange("credit", e.target.value)}
          placeholder="e.g. teutopress"
          className="w-full rounded-md border border-ink-200 px-2.5 py-1.5"
        />
        <datalist id="credit-list">
          {facets?.credits.map((c) => (
            <option key={c.value} value={c.value}>
              {`${c.value} (${c.count})`}
            </option>
          ))}
        </datalist>
        {facets && facets.credits.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            {facets.credits.slice(0, 5).map((c) => (
              <button
                key={c.value}
                onClick={() => onChange("credit", state.credit === c.value ? "" : c.value)}
                className={`rounded-full border px-2 py-0.5 ${
                  state.credit === c.value
                    ? "border-ink-900 bg-ink-900 text-white"
                    : "border-ink-200 bg-ink-50 text-ink-600 hover:border-ink-400"
                }`}
                aria-pressed={state.credit === c.value}
              >
                {c.value.replace(/^IMAGO \/ /, "")} <span className="opacity-60">({c.count})</span>
              </button>
            ))}
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-2 block font-medium text-ink-900">Date range</legend>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-xs text-ink-600">From</span>
            <input
              type="date"
              value={state.dateFrom}
              onChange={(e) => onChange("dateFrom", e.target.value)}
              className="w-full rounded-md border border-ink-200 px-2 py-1.5"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-ink-600">To</span>
            <input
              type="date"
              value={state.dateTo}
              onChange={(e) => onChange("dateTo", e.target.value)}
              className="w-full rounded-md border border-ink-200 px-2 py-1.5"
            />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 block font-medium text-ink-900">Restrictions</legend>
        <div className="flex flex-wrap gap-1.5">
          {(facets?.restrictions ?? []).slice(0, 12).map((r) => {
            const active = state.restrictions.includes(r.value);
            return (
              <button
                key={r.value}
                onClick={() => onToggleRestriction(r.value)}
                aria-pressed={active}
                className={`rounded-full border px-2 py-0.5 text-xs ${
                  active
                    ? "border-ink-900 bg-ink-900 text-white"
                    : "border-ink-200 bg-ink-50 text-ink-600 hover:border-ink-400"
                }`}
              >
                {r.value} <span className="opacity-60">({r.count})</span>
              </button>
            );
          })}
          {(!facets || facets.restrictions.length === 0) && (
            <span className="text-xs text-ink-400">No restriction facets indexed yet.</span>
          )}
        </div>
      </fieldset>
    </div>
  );
}
