'use client';
/**
 * Flat picker (BR-27-60): tower tiles, then floor rows, then flat buttons. The floor rows are windowed so a society
 * of 2,000 flats renders only what is on screen. A short search finds a flat by its label.
 */
import { useMemo, useState } from 'react';
import { useT } from '@/lib/i18n';
import type { BootstrapUnit } from '@/types/gate';
import { groupUnits, searchUnits, visibleRows, type Tower } from './flatPicker';

const ROW_H = 88;

export function FlatPicker({
  units,
  value,
  onChange,
}: {
  units: BootstrapUnit[];
  value: number | null;
  onChange: (unit: BootstrapUnit | null) => void;
}) {
  const { t } = useT();
  const towers = useMemo(() => groupUnits(units), [units]);
  const [towerKey, setTowerKey] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const tower: Tower | null =
    towers.length === 1 ? towers[0] : (towers.find(tw => tw.key === towerKey) ?? null);
  const selected = value ? units.find(u => u.id === value) : undefined;
  const found = useMemo(() => searchUnits(units, q), [units, q]);
  const towerName = (tw: Tower) => tw.name ?? t('gate.visitor.flat.tower', { n: tw.index });

  if (selected)
    return (
      <div className="flex flex-wrap items-center gap-3" data-testid="gate-flat-picked">
        <span className="g-chip g-tone-ok text-[1.25rem]">✓ {selected.label}</span>
        <button type="button" className="g-btn" onClick={() => onChange(null)}>
          {t('gate.visitor.flat.change')}
        </button>
      </div>
    );

  const flatButton = (u: BootstrapUnit) => (
    <button
      key={u.id}
      type="button"
      className="g-btn min-w-[5.5rem] shrink-0 text-[1.125rem]"
      onClick={() => {
        setQ('');
        onChange(u);
      }}
    >
      {u.label}
    </button>
  );

  return (
    <div className="flex flex-col gap-3" data-testid="gate-flat-picker">
      <input
        type="search"
        inputMode="text"
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder={t('gate.visitor.flat.search')}
        aria-label={t('gate.visitor.flat.search')}
        className="g-btn w-full max-w-md justify-start text-left font-normal"
      />
      {q.trim() ? (
        found.length ? (
          <div className="flex flex-wrap gap-[var(--g-gap)]">{found.map(flatButton)}</div>
        ) : (
          <p>{t('gate.visitor.flat.none')}</p>
        )
      ) : !tower ? (
        units.length ? (
          <div className="g-grid" role="group" aria-label={t('gate.visitor.flat.towers')}>
            {towers.map(tw => (
              <button
                key={tw.key}
                type="button"
                className="g-tile !min-h-[6rem]"
                onClick={() => setTowerKey(tw.key)}
              >
                <span className="text-[1.5rem] font-bold">{towerName(tw)}</span>
                <span className="text-[var(--g-muted)]">
                  {t('gate.visitor.flat.count', { count: tw.count })}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p>{t('gate.visitor.flat.empty')}</p>
        )
      ) : (
        <>
          {towers.length > 1 && (
            <div className="flex items-center gap-3">
              <button type="button" className="g-btn" onClick={() => setTowerKey(null)}>
                ← {t('gate.visitor.flat.allTowers')}
              </button>
              <strong className="text-[1.25rem]">{towerName(tower)}</strong>
            </div>
          )}
          <FloorRows tower={tower} render={flatButton} />
        </>
      )}
    </div>
  );
}

function FloorRows({ tower, render }: { tower: Tower; render: (u: BootstrapUnit) => React.ReactNode }) {
  const { t } = useT();
  const [view, setView] = useState({ top: 0, height: 0 });
  const rows = tower.floors;
  const { start, end } = visibleRows({
    scrollTop: view.top,
    viewport: view.height,
    rowHeight: ROW_H,
    total: rows.length,
  });
  return (
    <div
      className="relative max-h-[50dvh] overflow-y-auto"
      onScroll={e => setView({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })}
      data-testid="gate-floor-rows"
    >
      <div style={{ height: rows.length * ROW_H, position: 'relative' }}>
        {rows.slice(start, end).map((row, i) => (
          <div
            key={row.key}
            className="absolute right-0 left-0 flex items-center gap-[var(--g-gap)] overflow-x-auto"
            style={{ top: (start + i) * ROW_H, height: ROW_H }}
            role="group"
            aria-label={
              row.floor === null
                ? t('gate.visitor.flat.otherFloor')
                : t('gate.visitor.flat.floor', { n: row.floor })
            }
          >
            <span className="w-16 shrink-0 font-semibold text-[var(--g-muted)]">
              {row.floor === null ? '–' : t('gate.visitor.flat.floorShort', { n: row.floor })}
            </span>
            {row.units.map(render)}
          </div>
        ))}
      </div>
    </div>
  );
}
