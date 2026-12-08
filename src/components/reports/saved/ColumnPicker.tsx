'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import type { ReportColumnDef } from '@/types/reports';
import { useReportsCaps } from '../hooks';

export const MAX_COLUMNS = 40;

interface Item {
  key: string;
  on: boolean;
}

/** The chosen columns first (in their order), then the rest of the definition, unticked. */
export function initialColumns(columns: ReportColumnDef[], value: string[] | null): Item[] {
  const known = new Set(columns.map(c => c.key));
  const chosen = (value ?? columns.filter(c => c.defaultVisible).map(c => c.key)).filter(k => known.has(k));
  return [
    ...chosen.map(key => ({ key, on: true })),
    ...columns.filter(c => !chosen.includes(c.key)).map(c => ({ key: c.key, on: false })),
  ];
}

/**
 * Column picker (Premium `reports.custom_report_builder`, F17, BR-24-25): tick and order 1-40 of the report's
 * columns with Up / Down buttons (works with a thumb on phones). Apply hands the ordered keys to the viewer;
 * "Use default columns" hands back `null` (the definition's `defaultVisible` set). Phone and email columns stay masked.
 */
export function ColumnPicker({
  open,
  onClose,
  columns,
  value,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  columns: ReportColumnDef[];
  value: string[] | null;
  onChange: (keys: string[] | null) => void;
}) {
  if (!open) return null;
  return (
    <Picker
      key={JSON.stringify(value)}
      onClose={onClose}
      columns={columns}
      value={value}
      onChange={onChange}
    />
  );
}

function Picker({
  onClose,
  columns,
  value,
  onChange,
}: {
  onClose: () => void;
  columns: ReportColumnDef[];
  value: string[] | null;
  onChange: (keys: string[] | null) => void;
}) {
  const caps = useReportsCaps();
  const [items, setItems] = useState<Item[]>(() => initialColumns(columns, value));
  const byKey = new Map(columns.map(c => [c.key, c]));
  const chosen = items.filter(i => i.on).map(i => i.key);
  const max = Math.min(MAX_COLUMNS, columns.length);
  const invalid = chosen.length < 1 || chosen.length > max;
  const locked = !caps.saved.columns;

  const toggle = (key: string) => setItems(l => l.map(i => (i.key === key ? { ...i, on: !i.on } : i)));
  const move = (index: number, by: -1 | 1) =>
    setItems(l => {
      const j = index + by;
      if (j < 0 || j >= l.length) return l;
      const next = [...l];
      [next[index], next[j]] = [next[j], next[index]];
      return next;
    });

  return (
    <Modal
      open
      onClose={onClose}
      title="Columns"
      description="Pick the columns to show and their order. Exports use the same choice."
      footer={
        <>
          <Button
            variant="ghost"
            disabled={locked}
            onClick={() => {
              onChange(null);
              onClose();
            }}
          >
            Use default columns
          </Button>
          <Button
            disabled={locked || invalid}
            onClick={() => {
              onChange(chosen);
              onClose();
            }}
          >
            Apply
          </Button>
        </>
      }
    >
      {locked ? (
        <p className="mb-3 rounded-[12px] bg-[#f6e6c9] px-3 py-2 text-[13px] text-[#6f4200]">
          Choosing columns is part of the Premium plan.
        </p>
      ) : (
        <p
          className={`mb-3 text-[12.5px] ${invalid ? 'font-medium text-bad' : 'text-muted'}`}
          aria-live="polite"
        >
          {chosen.length} of {columns.length} columns chosen. Pick at least 1
          {max < columns.length ? `, at most ${max}` : ''}.
        </p>
      )}
      <ol className="flex flex-col gap-1.5" aria-label="Columns">
        {items.map((it, i) => {
          const c = byKey.get(it.key);
          const label = c?.label ?? it.key;
          return (
            <li key={it.key} className="flex items-center gap-2 rounded-[12px] bg-white/70 px-3 py-2">
              <label className="flex min-w-0 flex-1 items-center gap-2.5 text-[14px]">
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-[#14232c]"
                  checked={it.on}
                  disabled={locked}
                  onChange={() => toggle(it.key)}
                />
                <span className="truncate">{label}</span>
                {c?.pii && <span className="shrink-0 text-[11.5px] text-muted">masked</span>}
              </label>
              <Button
                size="xs"
                variant="ghost"
                aria-label={`Move ${label} up`}
                disabled={locked || i === 0}
                onClick={() => move(i, -1)}
              >
                ↑
              </Button>
              <Button
                size="xs"
                variant="ghost"
                aria-label={`Move ${label} down`}
                disabled={locked || i === items.length - 1}
                onClick={() => move(i, 1)}
              >
                ↓
              </Button>
            </li>
          );
        })}
      </ol>
    </Modal>
  );
}
