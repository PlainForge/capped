import { useLayoutEffect, useRef, useState } from 'react';
import { formatMoney } from '../lib/money';

// Small charts for the Records page, drawn with plain SVG/HTML. Colors come from CSS tokens
// (styles.css, "Records"), so light and dark mode each get their own steps. Every value a
// tooltip shows is also printed on the chart or in a table beside it.

// ---------- Tooltip ----------
function useTooltip() {
  const box = useRef(null);
  const [tip, setTip] = useState(null);
  const place = (target, content) => {
    const host = box.current?.getBoundingClientRect();
    const r = target.getBoundingClientRect();
    if (!host) return;
    setTip({ x: r.left + r.width / 2 - host.left, y: r.top - host.top, content });
  };
  const tooltip = tip && (
    <div className="chart-tip" style={{ left: tip.x, top: tip.y }} role="status">
      <strong>{tip.content.value}</strong>
      <span>{tip.content.label}</span>
      {tip.content.extra && <small>{tip.content.extra}</small>}
    </div>
  );
  return { box, tooltip, place, hide: () => setTip(null) };
}

// Hover and keyboard focus show the same tooltip.
const tipProps = (t, content) => ({
  tabIndex: 0,
  onPointerEnter: (e) => t.place(e.currentTarget, content),
  onPointerLeave: t.hide,
  onFocus: (e) => t.place(e.currentTarget, content),
  onBlur: t.hide,
});

// Round axis steps: 0, 50, 100… or 0, 1,000, 2,000…
function niceTicks(max, count = 4) {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  const ticks = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(Math.round(v * 100) / 100);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

const compact = (v, currency) =>
  v >= 10000
    ? new Intl.NumberFormat(undefined, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(v)
    : new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(v);

// ---------- Column chart: spending per cycle, budget as a marker ----------
// items: [{ key, label, short, value, budget, selected }]
export function CycleChart({ items, currency, onSelect, title }) {
  const t = useTooltip();
  const [width, setWidth] = useState(320);
  useLayoutEffect(() => {
    const el = t.box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth || 320));
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const height = 200;
  const pad = { top: 22, right: 8, bottom: 26, left: 52 };
  const plotW = Math.max(60, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;
  const max = Math.max(1, ...items.map((d) => Math.max(d.value, d.budget || 0)));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1];
  const y = (v) => pad.top + plotH - (v / top) * plotH;
  const slot = plotW / Math.max(1, items.length);
  const bar = Math.min(24, slot * 0.56);
  const labelEvery = Math.ceil(items.length / Math.max(1, Math.floor(plotW / 44)));

  return (
    <div className="chart" ref={t.box}>
      <svg width={width} height={height} role="img" aria-label={title}>
        {ticks.map((v) => (
          <g key={v}>
            <line className={v === 0 ? 'chart-base' : 'chart-grid'} x1={pad.left} x2={pad.left + plotW} y1={y(v)} y2={y(v)} />
            <text className="chart-tick" x={pad.left - 8} y={y(v)} dy="0.32em" textAnchor="end">
              {compact(v, currency)}
            </text>
          </g>
        ))}
        {items.map((d, i) => {
          const cx = pad.left + slot * i + slot / 2;
          const h = Math.max(0, y(0) - y(d.value));
          const r = Math.min(4, h, bar / 2);
          const x0 = cx - bar / 2;
          const yTop = y(d.value);
          // 4px rounded data-end, square at the baseline.
          const path = h
            ? `M${x0},${y(0)} V${yTop + r} Q${x0},${yTop} ${x0 + r},${yTop} H${x0 + bar - r} Q${x0 + bar},${yTop} ${x0 + bar},${yTop + r} V${y(0)} Z`
            : '';
          const over = d.budget > 0 && d.value > d.budget;
          return (
            <g
              key={d.key}
              className={`chart-col ${d.selected ? 'on' : ''}`}
              role="button"
              aria-label={`${d.label}: ${formatMoney(d.value, currency)} spent${d.budget ? ` of ${formatMoney(d.budget, currency)}` : ''}`}
              onClick={() => onSelect?.(d.key)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect?.(d.key))}
              {...tipProps(t, {
                value: formatMoney(d.value, currency),
                label: d.label,
                extra: d.budget ? `${over ? 'Over' : 'Of'} a ${formatMoney(d.budget, currency)} budget` : '',
              })}
            >
              <rect className="chart-hit" x={cx - slot / 2} y={pad.top - 14} width={slot} height={plotH + 14} />
              {path && <path className="chart-bar" d={path} />}
              {d.budget > 0 && (
                <line className="chart-budget" x1={cx - bar / 2 - 5} x2={cx + bar / 2 + 5} y1={y(d.budget)} y2={y(d.budget)} />
              )}
              {d.selected && d.value > 0 && (
                <text className="chart-value" x={cx} y={Math.min(yTop, d.budget ? y(d.budget) : yTop) - 7} textAnchor="middle">
                  {compact(d.value, currency)}
                </text>
              )}
              {i % labelEvery === 0 && (
                <text className={`chart-x ${d.selected ? 'on' : ''}`} x={cx} y={height - 8} textAnchor="middle">
                  {d.short}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="chart-legend" aria-hidden="true">
        <span>
          <i className="key-bar" /> Spent
        </span>
        <span>
          <i className="key-line" /> Budget
        </span>
        <span>
          <i className="key-bar muted" /> Other cycles
        </span>
      </div>
      {t.tooltip}
    </div>
  );
}

// ---------- Meter list: each category's spending against its budget ----------
// rows: [{ key, label, lead, spent, budget }]. The fill shows how full it is: normal, nearly
// used up (over 80%) or over budget, the last always with an "over" label as well.
export function MeterList({ rows, currency }) {
  const t = useTooltip();
  return (
    <div className="chart meter-list" ref={t.box}>
      {rows.map((r) => {
        const pct = r.budget > 0 ? (r.spent / r.budget) * 100 : r.spent > 0 ? 100 : 0;
        const state = pct > 100 ? 'over' : pct > 80 ? 'warn' : '';
        const left = r.budget - r.spent;
        return (
          <div
            key={r.key}
            className="meter-row"
            aria-label={`${r.label}: ${formatMoney(r.spent, currency)} of ${formatMoney(r.budget, currency)}`}
            {...tipProps(t, {
              value: `${Math.round(pct)}% used`,
              label: r.label,
              extra: left < 0 ? `${formatMoney(-left, currency)} over` : `${formatMoney(left, currency)} left`,
            })}
          >
            <span className="meter-name">
              {r.lead}
              <span>{r.label}</span>
            </span>
            <span className={`meter-track ${state}`} aria-hidden="true">
              <span style={{ width: `${Math.min(100, pct)}%` }} />
            </span>
            <span className="meter-figure">
              <strong>{formatMoney(r.spent, currency)}</strong>
              <small className={state === 'over' ? 'over' : ''}>
                {state === 'over' ? `▲ ${formatMoney(-left, currency)} over` : `of ${formatMoney(r.budget, currency)}`}
              </small>
            </span>
          </div>
        );
      })}
      {t.tooltip}
    </div>
  );
}

// ---------- Ranked bars: who spent how much (one hue, biggest first) ----------
// rows: [{ key, label, lead, value }]
export function BarList({ rows, currency }) {
  const t = useTooltip();
  const max = Math.max(1, ...rows.map((r) => r.value));
  const total = rows.reduce((s, r) => s + r.value, 0) || 1;
  return (
    <div className="chart bar-list" ref={t.box}>
      {rows.map((r) => (
        <div
          key={r.key}
          className="bar-row"
          aria-label={`${r.label}: ${formatMoney(r.value, currency)}`}
          {...tipProps(t, { value: formatMoney(r.value, currency), label: r.label, extra: `${Math.round((r.value / total) * 100)}% of the spending` })}
        >
          <span className="meter-name">
            {r.lead}
            <span>{r.label}</span>
          </span>
          <span className="bar-lane" aria-hidden="true">
            <span className="bar-fill" style={{ width: `calc((100% - 92px) * ${r.value / max})` }} />
            <span className="bar-value">{formatMoney(r.value, currency)}</span>
          </span>
        </div>
      ))}
      {t.tooltip}
    </div>
  );
}
