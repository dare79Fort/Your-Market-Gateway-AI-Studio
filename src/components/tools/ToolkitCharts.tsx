import React, { useMemo, useState } from 'react';

export interface LineChartSeries {
  id: string;
  label: string;
  color: string;
  dashed?: boolean;
  fillArea?: boolean;
  values: number[];
}

export interface ChartThresholdLine {
  label: string;
  value: number;
  color: string;
  dashed?: boolean;
}

/**
 * Interactive, zero-dependency institutional SVG line/area chart.
 * Supports mouse hover & keyboard Left/Right navigation with a non-clipping readout bar.
 */
export function InteractiveLineChart({
  title,
  subtitle,
  xLabels,
  xAxisLabel,
  yAxisLabel,
  series,
  thresholds = [],
  formatY,
  formatX = (lbl) => lbl,
  yMinOverride,
  yMaxOverride,
  ariaSummary,
  height = 240,
}: {
  title: string;
  subtitle?: string;
  xLabels: string[];
  xAxisLabel?: string;
  yAxisLabel?: string;
  series: LineChartSeries[];
  thresholds?: ChartThresholdLine[];
  formatY: (value: number) => string;
  formatX?: (label: string, index: number) => string;
  yMinOverride?: number;
  yMaxOverride?: number;
  ariaSummary?: string;
  height?: number;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const count = xLabels.length;
  const width = 680;
  const padLeft = 74;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { yMin, yMax, yTicks } = useMemo(() => {
    const allVals: number[] = [];
    for (const s of series) {
      for (const v of s.values) {
        if (Number.isFinite(v)) allVals.push(v);
      }
    }
    for (const t of thresholds) {
      if (Number.isFinite(t.value)) allVals.push(t.value);
    }
    let minVal = allVals.length ? Math.min(...allVals) : 0;
    let maxVal = allVals.length ? Math.max(...allVals) : 100;

    if (yMinOverride !== undefined) minVal = Math.min(minVal, yMinOverride);
    if (yMaxOverride !== undefined) maxVal = Math.max(maxVal, yMaxOverride);

    if (Math.abs(maxVal - minVal) < 1e-9) {
      maxVal = minVal + 1;
      minVal = minVal - 1;
    } else {
      const pad = (maxVal - minVal) * 0.08;
      if (yMinOverride === undefined) {
        minVal = minVal >= 0 && minVal - pad < 0 ? 0 : minVal - pad;
      }
      if (yMaxOverride === undefined) {
        maxVal = maxVal + pad;
      }
    }

    const tickCount = 4;
    const ticks: number[] = [];
    for (let i = 0; i <= tickCount; i++) {
      ticks.push(minVal + ((maxVal - minVal) * i) / tickCount);
    }
    return { yMin: minVal, yMax: maxVal, yTicks: ticks };
  }, [series, thresholds, yMinOverride, yMaxOverride]);

  const xPos = (i: number) =>
    count <= 1 ? padLeft + plotW / 2 : padLeft + (i / (count - 1)) * plotW;
  const yPos = (val: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, val));
    return padTop + plotH - ((clamped - yMin) / (yMax - yMin)) * plotH;
  };

  // Choose at most 6 evenly spaced X-axis labels so they never overlap
  const visibleXIndices = useMemo(() => {
    if (count <= 6) return xLabels.map((_, idx) => idx);
    const step = Math.ceil((count - 1) / 5);
    const idxs = new Set<number>([0, count - 1]);
    for (let i = step; i < count - 1; i += step) idxs.add(i);
    return Array.from(idxs).sort((a, b) => a - b);
  }, [count, xLabels]);

  const focusIdx = activeIndex !== null ? Math.min(count - 1, Math.max(0, activeIndex)) : count - 1;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (count === 0) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveIndex((prev) => (prev === null ? 0 : Math.min(count - 1, prev + 1)));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveIndex((prev) => (prev === null ? count - 1 : Math.max(0, prev - 1)));
    } else if (e.key === 'Escape') {
      setActiveIndex(null);
    }
  };

  if (count === 0 || series.length === 0) return null;

  return (
    <figure className="ymg-card p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <figcaption className="text-sm font-semibold text-[#101D30]">{title}</figcaption>
          {subtitle && <p className="text-xs text-[#5A6577] mt-0.5">{subtitle}</p>}
        </div>
        {/* Legend */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#334155]">
          {series.map((s) => (
            <span key={s.id} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block w-3 h-0.5 rounded-full"
                style={{
                  backgroundColor: s.color,
                  borderTop: s.dashed ? `2px dashed ${s.color}` : undefined,
                  height: s.dashed ? '0px' : '2.5px',
                }}
                aria-hidden="true"
              />
              <span>{s.label}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Interactive Readout Strip (never clips on mobile) */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#F8F7F3] border border-[#E2DDD3] rounded-lg text-xs"
        aria-live="polite"
      >
        <span className="font-semibold text-[#101D30]">
          {activeIndex !== null ? 'Selected Point: ' : 'Latest Point: '}
          <span className="font-mono text-[#365B78]">{formatX(xLabels[focusIdx], focusIdx)}</span>
        </span>
        <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
          {series.map((s) => (
            <span key={s.id} className="inline-flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: s.color }}
                aria-hidden="true"
              />
              <span className="text-[#5A6577] font-sans text-[11px]">{s.label}:</span>
              <span className="font-semibold text-[#101D30]">
                {formatY(s.values[focusIdx] ?? 0)}
              </span>
            </span>
          ))}
        </div>
      </div>

      <div
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onMouseLeave={() => setActiveIndex(null)}
        aria-label={ariaSummary || `${title}. Use Left and Right arrow keys to inspect data points.`}
        className="w-full overflow-x-auto focus:outline-none focus:ring-2 focus:ring-[#365B78]/40 rounded-lg"
      >
        <svg
          role="img"
          aria-label={ariaSummary || title}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[460px] h-auto select-none"
        >
          {/* Horizontal gridlines & Y ticks */}
          {yTicks.map((tick, idx) => {
            const y = yPos(tick);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#E2DDD3"
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#5A6577"
                  fontSize="10.5"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {formatY(tick)}
                </text>
              </g>
            );
          })}

          {/* Optional Y-axis label */}
          {yAxisLabel && (
            <text
              x={14}
              y={padTop + plotH / 2}
              transform={`rotate(-90, 14, ${padTop + plotH / 2})`}
              textAnchor="middle"
              fill="#5A6577"
              fontSize="10"
              fontWeight="600"
            >
              {yAxisLabel}
            </text>
          )}

          {/* Threshold reference lines */}
          {thresholds.map((t, idx) => {
            if (t.value < yMin || t.value > yMax) return null;
            const y = yPos(t.value);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke={t.color}
                  strokeWidth={1.5}
                  strokeDasharray={t.dashed !== false ? '5 4' : undefined}
                />
                <text
                  x={width - padRight - 4}
                  y={Math.max(padTop + 10, y - 4)}
                  textAnchor="end"
                  fill={t.color}
                  fontSize="10"
                  fontWeight="600"
                >
                  {t.label}
                </text>
              </g>
            );
          })}

          {/* Area fills */}
          {series.map((s) => {
            if (!s.fillArea || s.values.length < 2) return null;
            const pts = s.values.map((v, i) => `${xPos(i)},${yPos(v)}`).join(' ');
            const baseY = yPos(Math.max(yMin, 0));
            const areaPath = `M ${xPos(0)},${baseY} L ${pts} L ${xPos(s.values.length - 1)},${baseY} Z`;
            return <path key={`${s.id}-area`} d={areaPath} fill={s.color} fillOpacity={0.08} />;
          })}

          {/* Series polylines */}
          {series.map((s) => {
            const pathD = s.values
              .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i).toFixed(2)},${yPos(v).toFixed(2)}`)
              .join(' ');
            return (
              <path
                key={s.id}
                d={pathD}
                fill="none"
                stroke={s.color}
                strokeWidth={s.dashed ? 1.8 : 2.3}
                strokeDasharray={s.dashed ? '6 4' : undefined}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            );
          })}

          {/* Active vertical crosshair & dots */}
          {activeIndex !== null && (
            <g>
              <line
                x1={xPos(focusIdx)}
                y1={padTop}
                x2={xPos(focusIdx)}
                y2={padTop + plotH}
                stroke="#C4A269"
                strokeWidth={1.2}
                strokeDasharray="3 3"
              />
              {series.map((s) => (
                <circle
                  key={`${s.id}-dot`}
                  cx={xPos(focusIdx)}
                  cy={yPos(s.values[focusIdx] ?? 0)}
                  r={4.2}
                  fill="#FFFFFF"
                  stroke={s.color}
                  strokeWidth={2.4}
                />
              ))}
            </g>
          )}

          {/* X-axis baseline & labels */}
          <line
            x1={padLeft}
            y1={padTop + plotH}
            x2={width - padRight}
            y2={padTop + plotH}
            stroke="#CBD5E1"
            strokeWidth={1}
          />
          {visibleXIndices.map((idx) => (
            <text
              key={idx}
              x={xPos(idx)}
              y={padTop + plotH + 16}
              textAnchor={idx === 0 ? 'start' : idx === count - 1 ? 'end' : 'middle'}
              fill="#5A6577"
              fontSize="10.5"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            >
              {xLabels[idx]}
            </text>
          ))}
          {xAxisLabel && (
            <text
              x={padLeft + plotW / 2}
              y={height - 4}
              textAnchor="middle"
              fill="#5A6577"
              fontSize="10"
              fontWeight="600"
            >
              {xAxisLabel}
            </text>
          )}

          {/* Invisible hit zones for smooth hover / tap selection */}
          {xLabels.map((_, idx) => {
            const sliceW = count <= 1 ? plotW : plotW / (count - 1);
            const left = Math.max(padLeft, xPos(idx) - sliceW / 2);
            const right = Math.min(width - padRight, xPos(idx) + sliceW / 2);
            return (
              <rect
                key={`hit-${idx}`}
                x={left}
                y={padTop}
                width={Math.max(4, right - left)}
                height={plotH}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => setActiveIndex(idx)}
              />
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

export interface BarChartItem {
  label: string;
  shortLabel?: string;
  segments: Array<{
    label: string;
    value: number;
    color: string;
  }>;
  highlight?: boolean;
  detailNote?: string;
}

/**
 * Interactive stacked/single vertical SVG bar chart with accessible hover & keyboard readout.
 */
export function InteractiveBarChart({
  title,
  subtitle,
  items,
  formatY,
  legend,
  ariaSummary,
  height = 230,
}: {
  title: string;
  subtitle?: string;
  items: BarChartItem[];
  formatY: (val: number) => string;
  legend?: Array<{ label: string; color: string }>;
  ariaSummary?: string;
  height?: number;
}) {
  const defaultIdx = Math.max(
    0,
    items.findIndex((i) => i.highlight)
  );
  const [activeIndex, setActiveIndex] = useState<number>(defaultIdx);

  const width = 680;
  const padLeft = 72;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minVal, maxVal } = useMemo(() => {
    let mn = 0;
    let mx = 0;
    for (const item of items) {
      const posSum = item.segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
      const negSum = item.segments.reduce((acc, s) => acc + Math.min(0, s.value), 0);
      mx = Math.max(mx, posSum);
      mn = Math.min(mn, negSum);
    }
    if (mx === mn) mx = mn + 1;
    const pad = (mx - mn) * 0.1;
    return {
      minVal: mn < 0 ? mn - pad : 0,
      maxVal: mx > 0 ? mx + pad : 0,
    };
  }, [items]);

  const yPos = (val: number) =>
    padTop + plotH - ((val - minVal) / (maxVal - minVal)) * plotH;
  const zeroY = yPos(0);

  if (items.length === 0) return null;

  const safeIdx = Math.min(items.length - 1, Math.max(0, activeIndex));
  const selected = items[safeIdx];
  const selectedTotal = selected.segments.reduce((acc, s) => acc + s.value, 0);

  const slotW = plotW / items.length;
  const barW = Math.min(44, Math.max(8, slotW * 0.58));

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(items.length - 1, prev + 1));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    }
  };

  const yTicks = [minVal, (minVal + maxVal) / 2, maxVal];
  const labelStride = items.length > 12 ? Math.ceil(items.length / 8) : 1;

  return (
    <figure className="ymg-card p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <figcaption className="text-sm font-semibold text-[#101D30]">{title}</figcaption>
          {subtitle && <p className="text-xs text-[#5A6577] mt-0.5">{subtitle}</p>}
        </div>
        {legend && legend.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#334155]">
            {legend.map((l) => (
              <span key={l.label} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-xs"
                  style={{ backgroundColor: l.color }}
                  aria-hidden="true"
                />
                <span>{l.label}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Accessible Active Bar Readout */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#F8F7F3] border border-[#E2DDD3] rounded-lg text-xs"
        aria-live="polite"
      >
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[#101D30]">{selected.label}</span>
          {selected.detailNote && (
            <span className="text-[11px] text-[#5A6577]">· {selected.detailNote}</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
          {selected.segments.length > 1 &&
            selected.segments.map((seg) => (
              <span key={seg.label} className="text-[11px] text-[#5A6577]">
                {seg.label}: <strong className="text-[#101D30]">{formatY(seg.value)}</strong>
              </span>
            ))}
          <span className="font-semibold text-[#101D30]">Total: {formatY(selectedTotal)}</span>
        </div>
      </div>

      <div
        tabIndex={0}
        onKeyDown={handleKeyDown}
        aria-label={ariaSummary || `${title}. Use Left and Right arrow keys to inspect bars.`}
        className="w-full overflow-x-auto focus:outline-none focus:ring-2 focus:ring-[#365B78]/40 rounded-lg"
      >
        <svg
          role="img"
          aria-label={ariaSummary || title}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[440px] h-auto select-none"
        >
          {yTicks.map((t, idx) => {
            const y = yPos(t);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#E2DDD3"
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#5A6577"
                  fontSize="10.5"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {formatY(t)}
                </text>
              </g>
            );
          })}

          {/* Zero baseline */}
          <line
            x1={padLeft}
            y1={zeroY}
            x2={width - padRight}
            y2={zeroY}
            stroke="#94A3B8"
            strokeWidth={1.2}
          />

          {items.map((item, idx) => {
            const cx = padLeft + idx * slotW + slotW / 2;
            const x = cx - barW / 2;
            const isSelected = idx === safeIdx;

            let posAcc = 0;
            let negAcc = 0;

            return (
              <g
                key={`${item.label}-${idx}`}
                className="cursor-pointer"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => setActiveIndex(idx)}
              >
                {isSelected && (
                  <rect
                    x={padLeft + idx * slotW + 2}
                    y={padTop}
                    width={Math.max(4, slotW - 4)}
                    height={plotH}
                    fill="#C4A269"
                    fillOpacity={0.1}
                    rx={4}
                  />
                )}
                {item.segments.map((seg, sIdx) => {
                  if (seg.value >= 0) {
                    const yBottom = yPos(posAcc);
                    posAcc += seg.value;
                    const yTop = yPos(posAcc);
                    const h = Math.max(1, yBottom - yTop);
                    return (
                      <rect
                        key={sIdx}
                        x={x}
                        y={yTop}
                        width={barW}
                        height={h}
                        fill={seg.color}
                        opacity={isSelected || item.highlight ? 1 : 0.82}
                        stroke={item.highlight ? '#101D30' : 'none'}
                        strokeWidth={item.highlight ? 1.2 : 0}
                        rx={2}
                      />
                    );
                  } else {
                    const yTop = yPos(negAcc);
                    negAcc += seg.value;
                    const yBottom = yPos(negAcc);
                    const h = Math.max(1, yBottom - yTop);
                    return (
                      <rect
                        key={sIdx}
                        x={x}
                        y={yTop}
                        width={barW}
                        height={h}
                        fill={seg.color}
                        opacity={isSelected || item.highlight ? 1 : 0.82}
                        stroke={item.highlight ? '#101D30' : 'none'}
                        strokeWidth={item.highlight ? 1.2 : 0}
                        rx={2}
                      />
                    );
                  }
                })}

                {(idx % labelStride === 0 || idx === items.length - 1 || item.highlight) && (
                  <text
                    x={cx}
                    y={padTop + plotH + 17}
                    textAnchor="middle"
                    fill={isSelected || item.highlight ? '#101D30' : '#5A6577'}
                    fontWeight={isSelected || item.highlight ? '700' : '400'}
                    fontSize="10"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {item.shortLabel || item.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

export interface PriceLadderLevel {
  id: string;
  label: string;
  price: number;
  kind: 'resistance' | 'pivot' | 'support' | 'anchor' | 'retracement' | 'extension' | 'reference';
  note?: string;
}

/**
 * Interactive Technical Price-Level Ladder Chart for Pivot Points & Fibonacci Levels.
 * Never fabricates historical OHLC candles; optionally shows a clearly labelled schematic swing trajectory for Fibonacci.
 */
export function PriceLevelLadderChart({
  title,
  subtitle,
  levels,
  decimals = 5,
  schematicSwing,
  ariaSummary,
}: {
  title: string;
  subtitle?: string;
  levels: PriceLadderLevel[];
  decimals?: number;
  schematicSwing?: {
    direction: 'uptrend' | 'downtrend';
    swingLow: number;
    swingHigh: number;
  };
  ariaSummary?: string;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const validLevels = useMemo(
    () =>
      [...levels]
        .filter((l) => Number.isFinite(l.price))
        .sort((a, b) => b.price - a.price),
    [levels]
  );

  if (validLevels.length < 2) return null;

  const width = 680;
  const height = Math.max(260, Math.min(380, validLevels.length * 28 + 44));
  const padLeft = 104;
  const padRight = 106;
  const padTop = 20;
  const padBottom = 22;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const prices = validLevels.map((l) => l.price);
  const rawMin = Math.min(...prices);
  const rawMax = Math.max(...prices);
  const range = Math.max(1e-6, rawMax - rawMin);
  const yMin = rawMin - range * 0.06;
  const yMax = rawMax + range * 0.06;

  const yPos = (price: number) => padTop + plotH - ((price - yMin) / (yMax - yMin)) * plotH;

  const colorForKind: Record<PriceLadderLevel['kind'], string> = {
    resistance: '#B42318',
    pivot: '#C4A269',
    support: '#146C43',
    anchor: '#101D30',
    retracement: '#365B78',
    extension: '#9A5B13',
    reference: '#64748B',
  };

  const activeLevel =
    validLevels.find((l) => l.id === selectedId) ||
    validLevels.find((l) => l.kind === 'pivot' || l.kind === 'anchor') ||
    validLevels[0];

  return (
    <figure className="ymg-card p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <figcaption className="text-sm font-semibold text-[#101D30]">{title}</figcaption>
          {subtitle && <p className="text-xs text-[#5A6577] mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5A6577]">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-[#B42318]" aria-hidden="true" /> Resistance
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-[#C4A269]" aria-hidden="true" /> Pivot / Key
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-[#146C43]" aria-hidden="true" /> Support
          </span>
          {schematicSwing && (
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#365B78]" aria-hidden="true" /> Retracement
            </span>
          )}
        </div>
      </div>

      {/* Selected Level Readout */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#F8F7F3] border border-[#E2DDD3] rounded-lg text-xs"
        aria-live="polite"
      >
        <span className="font-semibold text-[#101D30]">
          Inspecting: <span style={{ color: colorForKind[activeLevel.kind] }}>{activeLevel.label}</span>
          {activeLevel.note && <span className="font-normal text-[#5A6577]"> — {activeLevel.note}</span>}
        </span>
        <span className="font-mono font-semibold text-[#101D30] tabular-nums">
          {activeLevel.price.toFixed(decimals)}
        </span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          role="img"
          aria-label={ariaSummary || title}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[460px] h-auto select-none"
        >
          {/* Subtle plot backdrop */}
          <rect
            x={padLeft}
            y={padTop}
            width={plotW}
            height={plotH}
            fill="#FCFBF9"
            stroke="#E2DDD3"
            rx={6}
          />

          {/* Clearly labelled illustrative schematic swing path for Fibonacci (never fake candlesticks) */}
          {schematicSwing && (
            <g>
              <path
                d={
                  schematicSwing.direction === 'uptrend'
                    ? `M ${padLeft + 30},${yPos(schematicSwing.swingLow)} L ${padLeft + plotW * 0.45},${yPos(schematicSwing.swingHigh)} L ${padLeft + plotW * 0.72},${yPos(schematicSwing.swingHigh - (schematicSwing.swingHigh - schematicSwing.swingLow) * 0.5)}`
                    : `M ${padLeft + 30},${yPos(schematicSwing.swingHigh)} L ${padLeft + plotW * 0.45},${yPos(schematicSwing.swingLow)} L ${padLeft + plotW * 0.72},${yPos(schematicSwing.swingLow + (schematicSwing.swingHigh - schematicSwing.swingLow) * 0.5)}`
                }
                fill="none"
                stroke="#101D30"
                strokeWidth={2}
                strokeDasharray="4 4"
                opacity={0.35}
              />
              <text
                x={padLeft + 10}
                y={padTop + 13}
                fill="#5A6577"
                fontSize="9.5"
                fontStyle="italic"
              >
                Illustrative schematic swing path ({schematicSwing.direction}) — not historical price candles
              </text>
            </g>
          )}

          {/* Horizontal Price Levels */}
          {validLevels.map((lvl) => {
            const y = yPos(lvl.price);
            const color = colorForKind[lvl.kind];
            const isSelected = activeLevel.id === lvl.id;
            const isDashed = lvl.kind === 'reference' || lvl.kind === 'extension';

            return (
              <g
                key={lvl.id}
                className="cursor-pointer"
                onMouseEnter={() => setSelectedId(lvl.id)}
                onClick={() => setSelectedId(lvl.id)}
              >
                <rect
                  x={0}
                  y={y - 9}
                  width={width}
                  height={18}
                  fill={isSelected ? color : 'transparent'}
                  fillOpacity={isSelected ? 0.08 : 0}
                />
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke={color}
                  strokeWidth={isSelected || lvl.kind === 'pivot' ? 2.2 : 1.3}
                  strokeDasharray={isDashed ? '5 4' : undefined}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill={isSelected ? '#101D30' : color}
                  fontWeight={isSelected || lvl.kind === 'pivot' ? '700' : '600'}
                  fontSize="10.5"
                >
                  {lvl.label}
                </text>
                <text
                  x={width - padRight + 8}
                  y={y + 3.5}
                  textAnchor="start"
                  fill={isSelected ? '#101D30' : '#334155'}
                  fontWeight={isSelected ? '700' : '500'}
                  fontSize="10.5"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {lvl.price.toFixed(decimals)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}
