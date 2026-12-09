import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { AppliedToolExample } from './ToolDetailPage';
import {
  calculateFibonacci,
  calculatePivotPoints,
  type PivotMethodLevels,
} from '../../../shared/tools/calculators';
import { PriceLevelLadderChart, type PriceLadderLevel } from '../../components/tools/ToolkitCharts';
import {
  CopySummaryButton,
  NumberField,
  SegmentedControl,
} from '../../components/tools/ToolkitInputs';

export function PivotFibonacciTool({
  appliedExample,
}: {
  appliedExample?: AppliedToolExample | null;
}) {
  const [mode, setMode] = useState<'pivots' | 'fibonacci'>('pivots');
  const [decimals, setDecimals] = useState(5);

  // Pivot state (EUR/USD realistic example)
  const [high, setHigh] = useState(1.0912);
  const [low, setLow] = useState(1.0804);
  const [close, setClose] = useState(1.0865);
  const [open, setOpen] = useState(1.0832);
  const [selectedMethod, setSelectedMethod] = useState<PivotMethodLevels['method']>('Classic');

  // Fibonacci state
  const [fibDirection, setFibDirection] = useState<'uptrend' | 'downtrend'>('uptrend');
  const [swingHigh, setSwingHigh] = useState(1.095);
  const [swingLow, setSwingLow] = useState(1.072);

  useEffect(() => {
    if (!appliedExample) return;
    const p = appliedExample.payload;
    if (p.mode === 'pivots' || p.mode === 'fibonacci') setMode(p.mode);
    if (typeof p.decimals === 'number') setDecimals(p.decimals);
    if (typeof p.high === 'number') setHigh(p.high);
    if (typeof p.low === 'number') setLow(p.low);
    if (typeof p.close === 'number') setClose(p.close);
    if (typeof p.open === 'number') setOpen(p.open);
    if (
      p.selectedMethod === 'Classic' ||
      p.selectedMethod === 'Woodie' ||
      p.selectedMethod === 'Camarilla' ||
      p.selectedMethod === 'DeMark'
    ) {
      setSelectedMethod(p.selectedMethod);
    }
    if (p.fibDirection === 'uptrend' || p.fibDirection === 'downtrend') {
      setFibDirection(p.fibDirection);
    }
    if (typeof p.swingHigh === 'number') setSwingHigh(p.swingHigh);
    if (typeof p.swingLow === 'number') setSwingLow(p.swingLow);
  }, [appliedExample]);

  const pivotResult = useMemo(
    () => calculatePivotPoints({ high, low, close, open }),
    [high, low, close, open]
  );

  const fibResult = useMemo(
    () => calculateFibonacci(fibDirection, swingHigh, swingLow),
    [fibDirection, swingHigh, swingLow]
  );

  const activePivotMethod = useMemo(
    () => pivotResult.methods.find((m) => m.method === selectedMethod) || pivotResult.methods[0],
    [pivotResult.methods, selectedMethod]
  );

  const pivotLadderLevels: PriceLadderLevel[] = useMemo(() => {
    if (!pivotResult.valid || !activePivotMethod) return [];
    const list: PriceLadderLevel[] = [];
    if (activePivotMethod.r4 !== undefined)
      list.push({ id: 'r4', label: 'R4', price: activePivotMethod.r4, kind: 'resistance', note: `${activePivotMethod.method} Resistance 4` });
    if (activePivotMethod.r3 !== undefined)
      list.push({ id: 'r3', label: 'R3', price: activePivotMethod.r3, kind: 'resistance', note: `${activePivotMethod.method} Resistance 3` });
    if (activePivotMethod.r2 !== undefined)
      list.push({ id: 'r2', label: 'R2', price: activePivotMethod.r2, kind: 'resistance', note: `${activePivotMethod.method} Resistance 2` });
    list.push({ id: 'r1', label: 'R1', price: activePivotMethod.r1, kind: 'resistance', note: `${activePivotMethod.method} Resistance 1` });
    list.push({ id: 'pp', label: 'Pivot (PP)', price: activePivotMethod.pp, kind: 'pivot', note: `${activePivotMethod.method} Central Pivot` });
    list.push({ id: 's1', label: 'S1', price: activePivotMethod.s1, kind: 'support', note: `${activePivotMethod.method} Support 1` });
    if (activePivotMethod.s2 !== undefined)
      list.push({ id: 's2', label: 'S2', price: activePivotMethod.s2, kind: 'support', note: `${activePivotMethod.method} Support 2` });
    if (activePivotMethod.s3 !== undefined)
      list.push({ id: 's3', label: 'S3', price: activePivotMethod.s3, kind: 'support', note: `${activePivotMethod.method} Support 3` });
    if (activePivotMethod.s4 !== undefined)
      list.push({ id: 's4', label: 'S4', price: activePivotMethod.s4, kind: 'support', note: `${activePivotMethod.method} Support 4` });
    list.push({ id: 'prev-close', label: 'Prior Close', price: close, kind: 'reference', note: 'Reference close price' });
    return list;
  }, [pivotResult.valid, activePivotMethod, close]);

  const fibLadderLevels: PriceLadderLevel[] = useMemo(() => {
    if (!fibResult.valid) return [];
    const list: PriceLadderLevel[] = [
      { id: 'swing-high', label: 'Swing High', price: fibResult.swingHigh, kind: 'anchor', note: fibDirection === 'uptrend' ? '0.0% Retracement / 100% Impulse' : '100% Retracement' },
      { id: 'swing-low', label: 'Swing Low', price: fibResult.swingLow, kind: 'anchor', note: fibDirection === 'uptrend' ? '100% Retracement' : '0.0% Retracement / 100% Impulse' },
      ...fibResult.retracements.map((r) => ({
        id: `ret-${r.ratioPercent}`,
        label: `Ret ${r.ratioPercent}`,
        price: r.price,
        kind: 'retracement' as const,
        note: `${fibDirection === 'uptrend' ? 'Pullback support' : 'Pullback resistance'}`,
      })),
      ...fibResult.extensions.slice(0, 3).map((e) => ({
        id: `ext-${e.ratioPercent}`,
        label: `Ext ${e.ratioPercent}`,
        price: e.price,
        kind: 'extension' as const,
        note: 'Two-point range projection',
      })),
    ];
    return list;
  }, [fibResult, fibDirection]);

  const handleReset = () => {
    setHigh(1.0912);
    setLow(1.0804);
    setClose(1.0865);
    setOpen(1.0832);
    setDecimals(5);
    setSelectedMethod('Classic');
    setFibDirection('uptrend');
    setSwingHigh(1.095);
    setSwingLow(1.072);
  };

  const summaryText =
    mode === 'pivots' && pivotResult.valid && activePivotMethod
      ? [
          `YMG Pivot Points (${activePivotMethod.method}) — H:${high} L:${low} C:${close} O:${open}`,
          `R3: ${activePivotMethod.r3?.toFixed(decimals) ?? '—'} | R2: ${activePivotMethod.r2?.toFixed(decimals) ?? '—'} | R1: ${activePivotMethod.r1.toFixed(decimals)}`,
          `PP: ${activePivotMethod.pp.toFixed(decimals)}`,
          `S1: ${activePivotMethod.s1.toFixed(decimals)} | S2: ${activePivotMethod.s2?.toFixed(decimals) ?? '—'} | S3: ${activePivotMethod.s3?.toFixed(decimals) ?? '—'}`,
        ].join('\n')
      : fibResult.valid
        ? [
            `YMG Fibonacci Levels (${fibDirection.toUpperCase()}) — High:${swingHigh} Low:${swingLow}`,
            `Retracements: ${fibResult.retracements.map((r) => `${r.ratioPercent}=${r.price.toFixed(decimals)}`).join(', ')}`,
            `Extensions (2-pt range): ${fibResult.extensions.map((e) => `${e.ratioPercent}=${e.price.toFixed(decimals)}`).join(', ')}`,
          ].join('\n')
        : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <SegmentedControl
          value={mode}
          onChange={setMode}
          options={[
            { value: 'pivots', label: 'Pivot Points (4 Methods)' },
            { value: 'fibonacci', label: 'Fibonacci Retracements & Extensions' },
          ]}
        />
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="pf-dec" className="font-semibold text-[#101D30]">
              Price Decimals:
            </label>
            <select
              id="pf-dec"
              value={decimals}
              onChange={(e) => setDecimals(Number(e.target.value))}
              className="bg-white border border-[#D8D2C6] rounded-md px-2 py-1 text-xs font-mono text-[#101D30]"
            >
              <option value={2}>2 (Gold / Indices)</option>
              <option value={3}>3 (JPY Pairs)</option>
              <option value={4}>4 (Standard FX)</option>
              <option value={5}>5 (5-Digit FX)</option>
            </select>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#5A6577] hover:text-[#101D30] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {mode === 'pivots' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-4 ymg-card p-6 space-y-4">
            <h2 className="font-serif text-lg font-semibold text-[#101D30] border-b border-[#EFECE5] pb-3">
              Prior Period OHLC Prices
            </h2>
            <NumberField id="pv-high" label="Prior High (H)" value={high} onChange={setHigh} min={0.0001} step="any" />
            <NumberField id="pv-low" label="Prior Low (L)" value={low} onChange={setLow} min={0.0001} step="any" />
            <NumberField id="pv-close" label="Prior Close (C)" value={close} onChange={setClose} min={0.0001} step="any" />
            <NumberField
              id="pv-open"
              label="Prior Open (O — Used by DeMark)"
              value={open}
              onChange={setOpen}
              min={0.0001}
              step="any"
              hint="OHLC consistency requires Low ≤ Open ≤ High and Low ≤ Close ≤ High."
              helpText="DeMark pivots compare Close vs Open to pick one of three conditional X formulas. Classic, Woodie, and Camarilla use High, Low, and Close only."
            />

            <div className="pt-2 border-t border-[#EFECE5]">
              <SegmentedControl
                label="Chart Ladder Method"
                value={selectedMethod}
                onChange={setSelectedMethod}
                options={[
                  { value: 'Classic', label: 'Classic' },
                  { value: 'Woodie', label: 'Woodie' },
                  { value: 'Camarilla', label: 'Camarilla' },
                  { value: 'DeMark', label: 'DeMark' },
                ]}
              />
            </div>
          </div>

          <div className="lg:col-span-8 space-y-6">
            {!pivotResult.valid ? (
              <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-5 text-sm text-[#991B1B]">
                {pivotResult.error}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-lg font-semibold text-[#101D30]">
                      {selectedMethod} Pivot Ladder &amp; 4-Method Comparison
                    </h2>
                    {activePivotMethod && (
                      <p className="text-xs font-mono text-[#5A6577] mt-0.5">
                        {activePivotMethod.formulaSummary}
                      </p>
                    )}
                  </div>
                  <CopySummaryButton summaryText={summaryText} />
                </div>

                <PriceLevelLadderChart
                  title={`${selectedMethod} Pivot Support & Resistance Map`}
                  subtitle="Hover or click any level to inspect exact price coordinates relative to prior close"
                  levels={pivotLadderLevels}
                  decimals={decimals}
                />

                <div className="ymg-card overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#F8F7F3] border-b border-[#E2DDD3] text-[#5A6577]">
                        <tr>
                          <th className="py-2.5 px-4 font-semibold">Level</th>
                          {pivotResult.methods.map((m) => (
                            <th key={m.method} className="py-2.5 px-4 font-semibold text-[#101D30]">
                              {m.method}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE5] font-mono tabular-nums">
                        {(
                          [
                            ['R4', 'r4', 'text-[#B42318]'],
                            ['R3', 'r3', 'text-[#B42318]'],
                            ['R2', 'r2', 'text-[#B42318]'],
                            ['R1', 'r1', 'text-[#B42318]'],
                            ['PP', 'pp', 'text-[#101D30] font-bold bg-[#FDF8EE]'],
                            ['S1', 's1', 'text-[#146C43]'],
                            ['S2', 's2', 'text-[#146C43]'],
                            ['S3', 's3', 'text-[#146C43]'],
                            ['S4', 's4', 'text-[#146C43]'],
                          ] as const
                        ).map(([label, key, cls]) => (
                          <tr key={label} className={label === 'PP' ? 'bg-[#FDF8EE]' : ''}>
                            <td className={`py-2 px-4 font-semibold ${cls}`}>{label}</td>
                            {pivotResult.methods.map((m) => {
                              const val = m[key];
                              return (
                                <td key={m.method} className="py-2 px-4 text-[#101D30]">
                                  {val !== undefined ? val.toFixed(decimals) : '—'}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-4 ymg-card p-6 space-y-5">
            <h2 className="font-serif text-lg font-semibold text-[#101D30] border-b border-[#EFECE5] pb-3">
              Swing Impulse Coordinates
            </h2>
            <SegmentedControl
              label="Primary Swing Direction"
              value={fibDirection}
              onChange={setFibDirection}
              helpText="Uptrend measures pullbacks downward from Swing High and projects two-point extensions upward above Swing High. Downtrend reverses both directions."
              options={[
                { value: 'uptrend', label: 'Uptrend (Low → High)' },
                { value: 'downtrend', label: 'Downtrend (High → Low)' },
              ]}
            />
            <NumberField
              id="fib-high"
              label="Swing High Price"
              value={swingHigh}
              onChange={setSwingHigh}
              min={0.0001}
              step="any"
            />
            <NumberField
              id="fib-low"
              label="Swing Low Price"
              value={swingLow}
              onChange={setSwingLow}
              min={0.0001}
              step="any"
            />
            <p className="text-[11px] text-[#5A6577] leading-relaxed bg-[#F8F7F3] border border-[#E2DDD3] rounded-lg p-3">
              {fibResult.extensionNote}
            </p>
          </div>

          <div className="lg:col-span-8 space-y-6">
            {!fibResult.valid ? (
              <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-5 text-sm text-[#991B1B]">
                {fibResult.error}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-serif text-lg font-semibold text-[#101D30]">
                    Fibonacci Price Ladder ({fibDirection === 'uptrend' ? 'Uptrend' : 'Downtrend'} · Range {fibResult.range.toFixed(decimals)})
                  </h2>
                  <CopySummaryButton summaryText={summaryText} />
                </div>

                <PriceLevelLadderChart
                  title={`Fibonacci Retracement & Two-Point Extension Levels (${fibDirection})`}
                  subtitle="Schematic impulse line illustrates swing orientation only — not historical candlestick data"
                  levels={fibLadderLevels}
                  decimals={decimals}
                  schematicSwing={{
                    direction: fibDirection,
                    swingLow: fibResult.swingLow,
                    swingHigh: fibResult.swingHigh,
                  }}
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="ymg-card overflow-hidden">
                    <div className="px-4 py-3 bg-[#F8F7F3] border-b border-[#EFECE5] text-xs font-semibold text-[#101D30]">
                      Retracement Levels (Pullback Zones)
                    </div>
                    <table className="w-full text-xs text-left">
                      <tbody className="divide-y divide-[#EFECE5] font-mono tabular-nums">
                        {fibResult.retracements.map((lvl) => (
                          <tr key={lvl.ratioPercent}>
                            <td className="py-2.5 px-4 font-semibold text-[#365B78]">{lvl.ratioPercent}</td>
                            <td className="py-2.5 px-4 text-right font-semibold text-[#101D30]">
                              {lvl.price.toFixed(decimals)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="ymg-card overflow-hidden">
                    <div className="px-4 py-3 bg-[#F8F7F3] border-b border-[#EFECE5] text-xs font-semibold text-[#101D30]">
                      Extension Levels (Two-Point Range Projections)
                    </div>
                    <table className="w-full text-xs text-left">
                      <tbody className="divide-y divide-[#EFECE5] font-mono tabular-nums">
                        {fibResult.extensions.map((lvl) => (
                          <tr key={lvl.ratioPercent}>
                            <td className="py-2.5 px-4 font-semibold text-[#9A5B13]">{lvl.ratioPercent}</td>
                            <td className="py-2.5 px-4 text-right font-semibold text-[#101D30]">
                              {lvl.price.toFixed(decimals)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
