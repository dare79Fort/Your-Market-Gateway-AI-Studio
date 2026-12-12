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
      <div className="ymg-card p-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-[#C4A269] shrink-0 mt-0.5" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-semibold text-[#365B78]">
                  Live Global FX Clock &amp; Weekend Status
                </p>
                <span
                  className={`px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide rounded border ${
                    snapshot.isWeekend
                      ? 'bg-[#F8F7F3] text-[#5A6577] border-[#D8D2C6]'
                      : 'bg-[#ECFDF3] text-[#146C43] border-[#ABEFC6]'
                  }`}
                >
                  {snapshot.isWeekend ? 'Weekend Recess — Closed' : 'Market Active'}
                </span>
              </div>
              <p className="font-mono text-lg font-semibold text-[#101D30] mt-0.5 tabular-nums">
                {snapshot.displayDateFormatted} · {snapshot.displayTimeFormatted}{' '}
                <span className="text-xs font-normal text-[#5A6577]">
                  ({snapshot.utcDateFormatted} · {snapshot.utcTimeFormatted})
                </span>
              </p>
              <p className="text-xs text-[#5A6577] mt-0.5">
                {snapshot.isWeekend
                  ? 'Global indicative spot FX market is currently in its weekend recess.'
                  : 'Global indicative spot FX market is active.'}{' '}
                <span className="font-semibold text-[#101D30]">{snapshot.weeklyMarketCountdown}</span>{' '}
                <span className="text-[#5A6577]">
                  ({snapshot.isWeekend ? 'Reopens' : 'Closes'}: {snapshot.nextGlobalTransitionDisplayFormatted})
                </span>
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

        <p className="text-[11px] text-[#5A6577] border-t border-[#EFECE5] pt-2.5 leading-relaxed">
          {snapshot.globalBoundaryNote}
        </p>
      </div>

      {/* 4 Financial Centre Cards with Local Day, Date, Time & Live Countdowns */}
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
                {s.isOpen ? 'Open' : snapshot.isWeekend ? 'Closed (Weekend)' : 'Closed'}
              </span>
            </div>
            <p className="text-xs text-[#5A6577]">{s.financialCentre}</p>
            <div className="pt-2 border-t border-[#EFECE5] space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[#5A6577]">Local Day &amp; Date</span>
                <span className="font-mono font-medium text-[#101D30] text-right">
                  {s.localDateFormatted}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#5A6577]">Local Time</span>
                <span className="font-mono font-semibold text-[#101D30] tabular-nums">
                  {s.localTimeFormatted}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#5A6577]">Scheduled ({effectiveTz === 'UTC' ? 'UTC' : 'Display TZ'})</span>
                <span className="font-mono text-[#101D30] tabular-nums">
                  {s.openDisplayTime} – {s.closeDisplayTime}
                </span>
              </div>
              <div className="flex justify-between gap-2">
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
      <div className="ymg-card p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#101D30]">
              24-Hour Indicative Session Timeline ({effectiveTz})
            </h2>
            <p className="text-xs text-[#5A6577] mt-0.5">
              Indicative regional session hours adjust dynamically for local Daylight Saving Time (DST) across Sydney, Tokyo, London, and New York.
            </p>
          </div>
          <span
            className={`text-xs font-mono font-semibold ${
              snapshot.isWeekend ? 'text-[#5A6577]' : 'text-[#9A5B13]'
            }`}
          >
            {snapshot.isWeekend
              ? `Dashed line = Current Time (${snapshot.displayTimeFormatted.split(' ')[0]} · Market Closed)`
              : `Gold line = Current Time (${snapshot.displayTimeFormatted.split(' ')[0]})`}
          </span>
        </div>

        {/* Clear 3-State Visual Legend */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-[#5A6577] border-y border-[#EFECE5] py-2.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3.5 h-2.5 rounded-xs bg-[#101D30]" />
            Active Trading Session
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3.5 h-2.5 rounded-xs bg-[#365B78]/45 border border-[#365B78]/40" />
            Scheduled Weekday Hours (Closed Now)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3.5 h-2.5 rounded-xs bg-[#EAE6DD] border border-dashed border-[#A8A092]" />
            Indicative Schedule — Inactive (Global Weekend Recess)
          </span>
        </div>

        {snapshot.isWeekend && (
          <div className="rounded-lg border border-[#D8D2C6] bg-[#F8F7F3] px-3.5 py-2.5 text-xs text-[#4A5568]">
            <strong className="text-[#101D30]">Global Weekend Recess:</strong> All four regional FX
            sessions are currently closed. Muted dashed bars below show indicative weekday schedules
            for educational reference only; the current-time marker does not indicate active trading.
          </div>
        )}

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
                const barClass = snapshot.isWeekend
                  ? 'bg-[#EAE6DD]/80 border border-dashed border-[#A8A092]'
                  : s.isOpen
                  ? 'bg-[#101D30]'
                  : 'bg-[#365B78]/45 border border-[#365B78]/35';

                return (
                  <div key={s.id} className="flex items-center gap-3">
                    <div className="w-28 shrink-0 text-xs font-semibold text-[#101D30] flex items-center gap-1.5">
                      <span>{s.name.replace(' Session', '')}</span>
                      {s.isOpen && (
                        <span
                          className="inline-block w-1.5 h-1.5 rounded-full bg-[#146C43]"
                          title="Currently active"
                        />
                      )}
                    </div>
                    <div className="relative flex-1 h-8 bg-[#F8F7F3] border border-[#E2DDD3] rounded-md overflow-hidden">
                      {segs.map((seg, idx) => (
                        <div
                          key={idx}
                          data-session-bar-state={
                            snapshot.isWeekend ? 'weekend-inactive' : s.isOpen ? 'active' : 'weekday-closed'
                          }
                          className={`absolute top-1 bottom-1 rounded-xs transition-colors ${barClass}`}
                          style={{ left: `${seg.leftPct}%`, width: `${seg.widthPct}%` }}
                          title={
                            snapshot.isWeekend
                              ? `${s.name} (Closed — Global Weekend Recess): Indicative weekday hours ${s.openDisplayTime}–${s.closeDisplayTime} (${effectiveTz})`
                              : `${s.name} (${s.isOpen ? 'Active' : 'Closed'}): ${s.openDisplayTime}–${s.closeDisplayTime} (${effectiveTz})`
                          }
                        />
                      ))}
                      {/* Current time vertical marker */}
                      <div
                        data-time-marker-state={snapshot.isWeekend ? 'weekend-closed' : 'active-week'}
                        className={
                          snapshot.isWeekend
                            ? 'absolute top-0 bottom-0 border-l-2 border-dashed border-[#8A8375] z-10'
                            : 'absolute top-0 bottom-0 w-0.5 bg-[#C4A269] z-10'
                        }
                        style={{ left: `${nowMarkerPct}%` }}
                        title={
                          snapshot.isWeekend
                            ? `Current time (${snapshot.displayTimeFormatted}) — Global FX market closed for weekend recess`
                            : `Current time (${snapshot.displayTimeFormatted})`
                        }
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
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#101D30]">
              High-Liquidity Session Overlaps (Dynamic DST Calculation)
            </h2>
            <p className="text-xs text-[#5A6577] mt-0.5">
              {snapshot.isWeekend
                ? 'All liquidity overlaps are inactive during the global weekend recess. Indicative weekday schedules are preserved below for educational reference.'
                : 'Overlap durations automatically reflect asymmetric spring/autumn DST transition dates between Europe, North America, and Australia.'}
            </p>
          </div>
          {snapshot.isWeekend && (
            <span className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide rounded border bg-[#F8F7F3] text-[#5A6577] border-[#D8D2C6]">
              All Overlaps Inactive (Weekend)
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {snapshot.overlapWindows.map((w) => (
            <div
              key={w.id}
              data-overlap-state={
                snapshot.isWeekend ? 'weekend-inactive' : w.isActive ? 'active' : 'scheduled'
              }
              className={`border rounded-xl p-4 space-y-1.5 ${
                snapshot.isWeekend
                  ? 'bg-[#F8F7F3] border-[#E2DDD3] opacity-85'
                  : w.isActive
                  ? 'bg-[#FDF8EE] border-[#C4A269]'
                  : 'bg-[#FCFBF9] border-[#E2DDD3]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#101D30]">{w.label}</p>
                {snapshot.isWeekend ? (
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#5A6577]">
                    Inactive (Weekend)
                  </span>
                ) : w.isActive ? (
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#9A5B13]">
                    Active Now
                  </span>
                ) : (
                  <span className="text-[10px] font-medium uppercase tracking-wide text-[#5A6577]">
                    Scheduled
                  </span>
                )}
              </div>
              <p
                className={`font-mono text-sm font-semibold ${
                  snapshot.isWeekend ? 'text-[#5A6577]' : 'text-[#365B78]'
                }`}
              >
                {w.startDisplayTime} – {w.endDisplayTime}{' '}
                <span className="text-xs font-normal text-[#5A6577]">
                  ({w.durationHours}h indicative)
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
