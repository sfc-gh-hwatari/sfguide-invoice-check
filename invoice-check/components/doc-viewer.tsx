'use client';

import { asset } from '@/lib/hosted';
import { cn } from '@/lib/utils';
import type { Box } from '@/lib/types';
import { useEffect, useState } from 'react';

/**
 * Page images of a document with the AI_EXTRACT citations drawn on top. Coordinates are percent of
 * the page width/height from the top-left corner, exactly as AI_EXTRACT returns them.
 */
export function DocViewer({
  fileName, pages, boxes, active, onPick, labels, alert = [],
}: {
  fileName: string;
  pages: number;
  boxes: Box[];
  active: string | null;
  onPick?: (field: string) => void;
  labels: Record<string, string>;
  alert?: string[]; // fields with an exception (drawn in vermilion)
}) {
  const stem = fileName.replace(/\.pdf$/i, '');
  const [page, setPage] = useState(1);
  const [show, setShow] = useState(true);

  // Jump to the page of the selected field
  useEffect(() => {
    if (!active) return;
    const b = boxes.find((x) => x.field === active);
    if (b && b.page !== page) setPage(b.page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const onPage = boxes.filter((b) => b.page === page);
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 text-xs">
        <span className="truncate text-muted-foreground" title={fileName}>{fileName}</span>
        <div className="ml-auto flex items-center gap-1">
          {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPage(p)}
              className={cn('num rounded px-2 py-0.5', p === page ? 'bg-primary text-primary-foreground' : 'border hover:bg-accent')}
              aria-label={`${p} ページ目`}
            >
              {p}
            </button>
          ))}
          <span className="text-muted-foreground">/ {pages} ページ</span>
        </div>
        <label className="flex items-center gap-1 text-muted-foreground">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="accent-[var(--hl-edge)]" />
          読み取り箇所
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-desk p-3 sm:p-4">
        <div className="relative mx-auto w-full max-w-[720px] bg-white shadow-[0_10px_30px_-18px_rgba(0,0,0,0.6)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={asset(`/docs/${stem}-${page}.webp`)} alt={`${fileName} の ${page} ページ目`} width={1191} height={1684} className="block h-auto w-full select-none" draggable={false} />
          {show && onPage.map((b, i) => {
            const isActive = active === b.field;
            const isAlert = alert.includes(b.field);
            return (
              <button
                key={`${b.field}-${i}`}
                type="button"
                title={labels[b.field] ?? b.field}
                onClick={() => onPick?.(b.field)}
                className={cn(
                  'absolute rounded-[2px] border transition-all',
                  isAlert ? 'border-stamp bg-[rgba(201,42,42,0.12)]' : 'border-[#d9a400]/70 bg-[rgba(253,230,138,0.38)]',
                  isActive && (isAlert ? 'z-10 border-2 bg-[rgba(201,42,42,0.2)] shadow-[0_0_0_3px_rgba(201,42,42,0.25)]' : 'z-10 border-2 border-[#d9a400] bg-[rgba(253,230,138,0.6)] shadow-[0_0_0_3px_rgba(217,164,0,0.25)]'),
                )}
                style={{ left: `${b.x1}%`, top: `${b.y1}%`, width: `${Math.max(0.6, b.x2 - b.x1)}%`, height: `${Math.max(0.6, b.y2 - b.y1)}%`, mixBlendMode: 'multiply' }}
                aria-label={`${labels[b.field] ?? b.field} の位置`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
