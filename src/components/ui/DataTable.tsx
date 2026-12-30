import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
} from 'lucide-react';

export interface DataTableColumn<T> {
  id: string;
  header: string;
  align?: 'left' | 'right';
  className?: string;
  headerClassName?: string;
  cell: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  title?: string;
  subtitle?: string;
  data: T[];
  columns: DataTableColumn<T>[];
  getRowId: (row: T) => string;
  onRowClick?: (row: T) => void;
  activeRowId?: string | null;
  searchPlaceholder?: string;
  searchFilter?: (row: T, query: string) => boolean;
  filterSlot?: React.ReactNode;
  headerActions?: React.ReactNode;
  exportCsv?: {
    filename: string;
    buildRows: (filtered: T[]) => string[][];
    headers: string[];
  };
  defaultPageSize?: number;
  pageSizeOptions?: number[];
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  itemLabel?: string;
}

function escapeCsvCell(value: string): string {
  const safe = String(value ?? '');
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Clean, high-density, paginated DataTable designed to pair with RecordDrawer.
 * Opening/closing a row's side panel NEVER resets the active page, search query, or filters.
 */
export function DataTable<T>({
  title,
  subtitle,
  data,
  columns,
  getRowId,
  onRowClick,
  activeRowId,
  searchPlaceholder = 'Search records…',
  searchFilter,
  filterSlot,
  headerActions,
  exportCsv,
  defaultPageSize = 10,
  pageSizeOptions = [10, 20, 50],
  emptyTitle = 'No records yet',
  emptyDescription = 'Records will appear here once added.',
  emptyAction,
  itemLabel = 'records',
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed || !searchFilter) return data;
    return data.filter((row) => searchFilter(row, trimmed));
  }, [data, query, searchFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const pageRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const rangeStart = filtered.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(filtered.length, page * pageSize);

  const handleExport = () => {
    if (!exportCsv) return;
    const lines = [
      exportCsv.headers.map(escapeCsvCell).join(','),
      ...exportCsv.buildRows(filtered).map((row) => row.map(escapeCsvCell).join(',')),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = exportCsv.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Compact page window (shows up to 5 page numbers)
  const visiblePages = useMemo(() => {
    const pages: number[] = [];
    const start = Math.max(1, Math.min(page - 2, totalPages - 4));
    const end = Math.min(totalPages, start + 4);
    for (let i = start; i <= end; i += 1) pages.push(i);
    return pages;
  }, [page, totalPages]);

  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper)]">
      {/* Header Row */}
      {(title || subtitle || headerActions || exportCsv) && (
        <div className="flex flex-col gap-3 border-b border-[var(--tone-border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="min-w-0">
            {title && (
              <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">{subtitle}</p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {exportCsv && (
              <button
                type="button"
                onClick={handleExport}
                disabled={filtered.length === 0}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3 text-[12.5px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-border-strong)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5 text-[var(--tone-ink-muted)]" strokeWidth={1.8} />
                <span>Export</span>
              </button>
            )}
            {headerActions}
          </div>
        </div>
      )}

      {/* Search + Filter Toolbar */}
      {(searchFilter || filterSlot) && (
        <div className="flex flex-col gap-2.5 border-b border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/25 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          {searchFilter ? (
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--tone-ink-subtle)]"
                strokeWidth={1.8}
              />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                className="h-9 w-full rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] pl-8.5 pr-3 text-[13px] text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] focus:outline-none"
              />
            </div>
          ) : (
            <div />
          )}
          {filterSlot && <div className="flex flex-wrap items-center gap-2">{filterSlot}</div>}
        </div>
      )}

      {/* Table Body */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <p className="text-[14px] font-semibold text-[var(--tone-ink)]">
            {query.trim() ? 'No matching results' : emptyTitle}
          </p>
          <p className="mt-1 max-w-sm text-[13px] text-[var(--tone-ink-subtle)]">
            {query.trim()
              ? `Try clearing "${query.trim()}" or adjusting your filters.`
              : emptyDescription}
          </p>
          {query.trim() ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setPage(1);
              }}
              className="mt-4 h-9 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-border-strong)]"
            >
              Clear search
            </button>
          ) : (
            emptyAction && <div className="mt-4">{emptyAction}</div>
          )}
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-[13.5px]">
              <thead className="border-b border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/30 text-[12px] font-medium text-[var(--tone-ink-subtle)]">
                <tr>
                  {columns.map((col, idx) => (
                    <th
                      key={col.id}
                      className={`whitespace-nowrap py-2.5 font-medium ${
                        idx === 0 ? 'pl-5 pr-4 sm:pl-6' : idx === columns.length - 1 ? 'pl-4 pr-5 sm:pr-6' : 'px-4'
                      } ${col.align === 'right' ? 'text-right' : 'text-left'} ${
                        col.headerClassName || ''
                      }`}
                    >
                      {col.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--tone-border)]">
                {pageRows.map((row) => {
                  const id = getRowId(row);
                  const isActive = activeRowId === id;
                  const clickable = Boolean(onRowClick);
                  return (
                    <tr
                      key={id}
                      onClick={clickable ? () => onRowClick?.(row) : undefined}
                      onKeyDown={
                        clickable
                          ? (e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onRowClick?.(row);
                              }
                            }
                          : undefined
                      }
                      tabIndex={clickable ? 0 : undefined}
                      className={`transition-colors duration-150 ${
                        clickable ? 'cursor-pointer focus-visible:outline-none' : ''
                      } ${
                        isActive
                          ? 'bg-[var(--tone-accent-soft)]/70'
                          : 'hover:bg-[var(--tone-paper-muted)]/45'
                      }`}
                    >
                      {columns.map((col, idx) => (
                        <td
                          key={col.id}
                          className={`py-2.5 align-middle ${
                            idx === 0
                              ? 'pl-5 pr-4 sm:pl-6'
                              : idx === columns.length - 1
                                ? 'pl-4 pr-5 sm:pr-6'
                                : 'px-4'
                          } ${col.align === 'right' ? 'text-right tabular-nums' : 'text-left'} ${
                            col.className || ''
                          }`}
                        >
                          {col.cell(row)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-col gap-3 border-t border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/20 px-5 py-3 text-[12.5px] text-[var(--tone-ink-subtle)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex flex-wrap items-center gap-3">
              <span className="tabular-nums">
                {rangeStart}–{rangeEnd} of {filtered.length} {itemLabel}
              </span>
              {filtered.length > Math.min(...pageSizeOptions) && (
                <label className="inline-flex items-center gap-1.5">
                  <span>Rows</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                    className="h-7 rounded-md border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-1.5 text-[12px] text-[var(--tone-ink)] focus:border-[var(--tone-accent)] focus:outline-none"
                  >
                    {pageSizeOptions.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={page === 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] text-[var(--tone-ink-muted)] transition-colors hover:text-[var(--tone-ink)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={1.8} />
                </button>
                {visiblePages.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPage(p)}
                    aria-current={page === p ? 'page' : undefined}
                    className={`tabular-nums inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-[12.5px] font-medium transition-colors ${
                      page === p
                        ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                        : 'border border-transparent text-[var(--tone-ink-muted)] hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={page === totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] text-[var(--tone-ink-muted)] transition-colors hover:text-[var(--tone-ink)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" strokeWidth={1.8} />
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
