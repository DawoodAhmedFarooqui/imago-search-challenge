"use client";

interface Props {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}

export function Pagination({ page, totalPages, onChange }: Props) {
  if (totalPages <= 1) return null;
  const windowStart = Math.max(1, page - 2);
  const windowEnd = Math.min(totalPages, page + 2);
  const pages: number[] = [];
  for (let i = windowStart; i <= windowEnd; i++) pages.push(i);

  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center justify-center gap-1.5 text-sm">
      <PageBtn label="‹ Prev" disabled={page <= 1} onClick={() => onChange(page - 1)} />
      {windowStart > 1 && (
        <>
          <PageBtn label="1" onClick={() => onChange(1)} />
          {windowStart > 2 && <span className="px-1 text-ink-400">…</span>}
        </>
      )}
      {pages.map((p) => (
        <PageBtn key={p} label={String(p)} active={p === page} onClick={() => onChange(p)} />
      ))}
      {windowEnd < totalPages && (
        <>
          {windowEnd < totalPages - 1 && <span className="px-1 text-ink-400">…</span>}
          <PageBtn label={String(totalPages)} onClick={() => onChange(totalPages)} />
        </>
      )}
      <PageBtn label="Next ›" disabled={page >= totalPages} onClick={() => onChange(page + 1)} />
    </nav>
  );
}

function PageBtn({
  label,
  onClick,
  active,
  disabled,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-current={active ? "page" : undefined}
      className={`min-w-[34px] rounded-md border px-2 py-1 transition ${
        active
          ? "border-ink-900 bg-ink-900 text-white"
          : "border-ink-200 bg-white text-ink-900 hover:border-ink-400 disabled:cursor-not-allowed disabled:opacity-40"
      }`}
    >
      {label}
    </button>
  );
}
