import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Globe } from 'lucide-react';
import type { AppliedToolExample } from './ToolDetailPage';
import { getMarketSessionsStatus } from '../../../shared/tools/calculators';
import { ContextualHelpTip } from '../../components/tools/ToolkitInputs';

const DISPLAY_TIMEZONE_OPTIONS = [
  { value: 'LOCAL', label: 'Browser Local Time' },
  { value: 'UTC', label: 'UTC (Coordinated Universal Time)' },
  { value: 'Europe/London', label: 'London (GMT / BST)' },
  { value: 'America/New_York', label: 'New York (EST / EDT)' },
  { value: 'Africa/Lagos', label: 'Lagos (WAT, UTC+1)' },
  { value: 'Africa/Johannesburg', label: 'Johannesburg (SAST, UTC+2)' },
  { value: 'Asia/Dubai', label: 'Dubai (GST, UTC+4)' },
  { value: 'Asia/Kolkata', label: 'Mumbai / Delhi (IST, UTC+5:30)' },
  { value: 'Asia/Singapore', label: 'Singapore (SGT, UTC+8)' },
  { value: 'Asia/Tokyo', label: 'Tokyo (JST, UTC+9)' },
  { value: 'Australia/Sydney', label: 'Sydney (AEST / AEDT)' },
];

function getSegmentsForBar(openHour: number, closeHour: number): Array<{ leftPct: number; widthPct: number }> {
  const o = ((openHour % 24) + 24) % 24;
  const c = ((closeHour % 24) + 24) % 24;
  if (o < c) {
    return [{ leftPct: (o / 24) * 100, widthPct: ((c - o) / 24) * 100 }];
  }
  return [
    { leftPct: (o / 24) * 100, widthPct: ((24 - o) / 24) * 100 },
    { leftPct: 0, widthPct: (c / 24) * 100 },
  ];
}

export function MarketSessionsTool({
  appliedExample,
}: {
  appliedExample?: AppliedToolExample | null;
}) {
  const [now, setNow] = useState<Date>(() => new Date());
  const browserTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }, []);
  const [selectedTz, setSelectedTz] = useState<string>('LOCAL');

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!appliedExample) return;
    const p = appliedExample.payload;
    if (typeof p.selectedTz === 'string') {
      setSelectedTz(p.selectedTz);
    }
  }, [appliedExample]);

  const effectiveTz = selectedTz === 'LOCAL' ? browserTz : selectedTz;
  const snapshot = useMemo(
    () => getMarketSessionsStatus(now, effectiveTz),
    [now, effectiveTz]
  );

  const nowMarkerPct = (snapshot.displayNowHour / 24) * 100;

  return (
    <div className="space-y-6">
      {/* Live Clock & Display Timezone Selector */}
      <div className="ymg-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Clock className="w-5 h-5 text-[#C4A269] shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-semibold text-[#365B78]">
              Live Global FX Clock &amp; Weekend Status
            </p>
            <p className="font-mono text-lg font-semibold text-[#101D30] mt-0.5 tabular-nums">
              {snapshot.displayTimeFormatted}{' '}
              <span className="text-xs font-normal text-[#5A6577]">
                ({snapshot.utcTimeFormatted})
              </span>
            </p>
            <p className="text-xs text-[#5A6577] mt-0.5">
              {snapshot.isWeekend
                ? 'Global spot FX market is currently in its weekend recess.'
                : 'Global spot FX market is active.'}{' '}
              <span className="font-semibold text-[#101D30]">{snapshot.weeklyMarketCountdown}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Globe className="w-4 h-4 text-[#365B78]" />
          <label htmlFor="ms-tz" className="text-xs font-semibold text-[#101D30] whitespace-nowrap">
            Display Timezone:
          </label>
          <ContextualHelpTip
            label="Display Timezone & DST"
            text="Translates all four global sessions, the 24-hour timeline, and dynamic Daylight Saving Time (DST) overlap durations into your chosen reference clock — including half-hour zones like IST (UTC+5:30)."
          />
          <select
            id="ms-tz"
            value={selectedTz}
            onChange={(e) => setSelectedTz(e.target.value)}
            className="bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-xs text-[#101D30] focus:border-[#365B78]"
          >
            {DISPLAY_TIMEZONE_OPTIONS.map((tz) => (
              <option key={tz.value} value={tz.value}>
                {tz.value === 'LOCAL' ? `Browser Local (${browserTz})` : tz.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4 Financial Centre Cards with Live Countdowns */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {snapshot.sessions.map((s) => (
          <div
            key={s.id}
            className={`ymg-card p-5 space-y-3 border-t-2 ${
              s.isOpen ? 'border-t-[#146C43]' : 'border-t-[#E2DDD3]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-lg font-semibold text-[#101D30]">{s.name}</h2>
              <span
                className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                  s.isOpen
                    ? 'bg-[#ECFDF3] text-[#146C43] border-[#ABEFC6]'
                    : 'bg-[#F8F7F3] text-[#5A6577] border-[#E2DDD3]'
                }`}
              >
                {s.isOpen ? 'Open' : 'Closed'}
              </span>
            </div>
            <p className="text-xs text-[#5A6577]">{s.financialCentre}</p>
            <div className="pt-2 border-t border-[#EFECE5] space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#5A6577]">Local Time</span>
                <span className="font-mono font-semibold text-[#101D30]">{s.localTimeFormatted}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5A6577]">In Display TZ</span>
                <span className="font-mono text-[#101D30]">
                  {s.openDisplayTime} – {s.closeDisplayTime}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5A6577]">Status</span>
                <span className={`font-mono font-medium ${s.isOpen ? 'text-[#146C43]' : 'text-[#365B78]'}`}>
                  {s.countdownLabel}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-[#5A6577] pt-1">
              Active pairs: <span className="font-mono text-[#334155]">{s.primaryPairs.join(', ')}</span>
            </p>
          </div>
        ))}
      </div>

      {/* 24-Hour Interactive Timeline in Chosen Display Timezone */}
      <div className="ymg-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#101D30]">
              24-Hour Session Timeline ({effectiveTz})
            </h2>
            <p className="text-xs text-[#5A6577] mt-0.5">
              Sessions dynamically adjust for local Daylight Saving Time (DST) across Sydney, Tokyo, London, and New York.
            </p>
          </div>
          <span className="text-xs font-mono text-[#9A5B13] font-semibold">
            Gold line = Current Time ({snapshot.displayTimeFormatted.split(' ')[0]})
          </span>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[600px] space-y-3.5">
            {/* Hour Scale */}
            <div className="grid grid-cols-12 text-[10px] font-mono text-[#5A6577] pl-32">
              {[0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22].map((h) => (
                <div key={h}>{String(h).padStart(2, '0')}:00</div>
              ))}
            </div>

            <div className="relative space-y-3">
              {snapshot.sessions.map((s) => {
                const segs = getSegmentsForBar(s.openDisplayHour, s.closeDisplayHour);
                return (
                  <div key={s.id} className="flex items-center gap-3">
                    <div className="w-28 shrink-0 text-xs font-semibold text-[#101D30]">
                      {s.name.replace(' Session', '')}
                    </div>
                    <div className="relative flex-1 h-8 bg-[#F8F7F3] border border-[#E2DDD3] rounded-md overflow-hidden">
                      {segs.map((seg, idx) => (
                        <div
                          key={idx}
                          className={`absolute top-1 bottom-1 rounded-xs transition-colors ${
                            s.isOpen ? 'bg-[#101D30]' : 'bg-[#365B78]/65'
                          }`}
                          style={{ left: `${seg.leftPct}%`, width: `${seg.widthPct}%` }}
                          title={`${s.name}: ${s.openDisplayTime}–${s.closeDisplayTime} (${effectiveTz})`}
                        />
                      ))}
                      {/* Current time vertical marker */}
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-[#C4A269] z-10"
                        style={{ left: `${nowMarkerPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Dynamic DST-Aware Overlap Windows */}
      <div className="ymg-card p-6 space-y-4">
        <div>
          <h2 className="font-serif text-lg font-semibold text-[#101D30]">
            High-Liquidity Session Overlaps (Dynamic DST Calculation)
          </h2>
          <p className="text-xs text-[#5A6577] mt-0.5">
            Overlap durations automatically reflect asymmetric spring/autumn DST transition dates between Europe, North America, and Australia.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {snapshot.overlapWindows.map((w) => (
            <div
              key={w.id}
              className={`border rounded-xl p-4 space-y-1.5 ${
                w.isActive
                  ? 'bg-[#FDF8EE] border-[#C4A269]'
                  : 'bg-[#FCFBF9] border-[#E2DDD3]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#101D30]">{w.label}</p>
                {w.isActive && (
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#9A5B13]">
                    Active Now
                  </span>
                )}
              </div>
              <p className="font-mono text-sm font-semibold text-[#365B78]">
                {w.startDisplayTime} – {w.endDisplayTime}{' '}
                <span className="text-xs font-normal text-[#5A6577]">
                  ({w.durationHours}h)
                </span>
              </p>
              <p className="text-[11px] text-[#5A6577] leading-snug">{w.description}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
