import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, FlaskConical, ShieldCheck } from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import { canUseReferralSimulator, runReferralSimulationBatch, type SimulationRow } from '../../lib/referralSimulatorBatch';
import { simulationCtaLabel as ctaLabel, simulationStatusLabel as label, sortSimulationRows, type SimulationSort, type SimulationSortKey } from '../../lib/referralSimulatorSort';
import type { SimulationResult, SimulatorOptions } from '../../../shared/commercial/referralSimulator';

const BASE = '/api/admin/referral-simulator';
const columns: { key: SimulationSortKey; label: string; description: string }[] = [
  { key: 'country', label: 'Requested / visitor', description: 'Sort by requested jurisdiction name, then visitor code' },
  { key: 'cta', label: 'Expected profile CTA', description: 'Sort by displayed profile button' },
  { key: 'redirect', label: 'Managed redirect', description: 'Sort by redirect status' },
  { key: 'permission', label: 'Client / affiliate permission', description: 'Sort by client status, then affiliate permission' },
  { key: 'details', label: 'Details', description: 'Sort by diagnostic priority: test errors, discrepancies, decision reasons, other results' },
];

export function ReferralSimulatorPanel({ adminToken, adminRole }: { adminToken: string; adminRole: string }) {
  if (!canUseReferralSimulator(adminRole)) return null;
  return <AuthorizedReferralSimulator adminToken={adminToken} />;
}

function AuthorizedReferralSimulator({ adminToken }: { adminToken: string }) {
  const [options, setOptions] = useState<SimulatorOptions | null>(null);
  const [optionsError, setOptionsError] = useState('');
  const [brokerId, setBrokerId] = useState(0);
  const [requested, setRequested] = useState('');
  const [visitor, setVisitor] = useState('');
  const [rows, setRows] = useState<SimulationRow[]>([]);
  const [sort, setSort] = useState<SimulationSort>({ key: 'country', direction: 'ascending' });
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const runId = useRef(0);

  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    setOptionsError('');
    setOptions(null);
    setRows([]);
    setTotal(0);
    setBusy(false);
    apiGet<SimulatorOptions>(BASE + '/options', adminToken, { signal: controller.signal })
      .then(data => {
        if (!current) return;
        setOptions(data);
        setBrokerId(data.brokers.find(b => b.slug === 'xm')?.id ?? data.brokers[0]?.id ?? 0);
        const initial = data.jurisdictions.find(j => j.iso2 === 'NG')?.iso2 ?? data.jurisdictions[0]?.iso2 ?? '';
        setRequested(initial);
        setVisitor(initial);
      })
      .catch(error => { if (current) setOptionsError(error.message || 'Unable to load simulator options.'); });
    return () => { current = false; controller.abort(); runId.current++; };
  }, [adminToken, reload]);

  const run = async (all: boolean) => {
    if (!options || !brokerId || busy) return;
    const inputs = all
      ? options.jurisdictions.map(j => ({ brokerId, requestedCountry: j.iso2, visitorCountry: j.iso2 }))
      : [{ brokerId, requestedCountry: requested, visitorCountry: visitor }];
    const id = ++runId.current;
    setRows([]);
    setTotal(inputs.length);
    setBusy(true);
    await runReferralSimulationBatch(
      inputs,
      input => apiSend<SimulationResult>(BASE + '/evaluate', 'POST', input, adminToken),
      row => setRows(old => [...old, row]),
      () => id === runId.current,
    );
    if (id === runId.current) setBusy(false);
  };

  const clearResults = () => { setRows([]); setTotal(0); };
  const results = rows.flatMap(row => row.result ? [row.result] : []);
  const available = results.filter(r => r.cta === 'partner' && r.redirect === 'allowed').length;
  const suppressed = results.filter(r => r.cta !== 'partner' && r.redirect !== 'allowed').length;
  const discrepancies = results.filter(r => r.discrepancy).length;
  const failed = rows.filter(row => row.error).length;
  const sorted = useMemo(() => sortSimulationRows(rows, sort), [rows, sort]);
  const changeSort = (key: SimulationSortKey) => setSort(previous => ({
    key,
    direction: previous.key === key && previous.direction === 'ascending' ? 'descending' : 'ascending',
  }));
  const valid = Boolean(brokerId && requested && visitor);
  const selectClass = 'w-full border border-[#D7D2C8] bg-white px-3 py-2 text-sm text-[#0F1B2D] disabled:opacity-60';
  return (
    <section aria-label="Referral Link Simulator" className="bg-white border border-[#D7D2C8] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl text-[#0F1B2D] flex items-center gap-2"><FlaskConical className="w-5 h-5 text-[#365B78]" /> Referral Link Simulator</h2>
          <p className="text-xs text-[#5B6472] mt-1">Test the expected public broker-profile button and managed redirect from any registered jurisdiction, independent of your real location.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#146C43] bg-[#E9F4ED] px-2.5 py-1.5"><ShieldCheck className="w-4 h-4"/> Read-only simulation</span>
      </div>
      <p className="text-xs bg-[#F8F7F3] border border-[#E6E2DA] px-3 py-2.5 text-[#334155]">
        Simulated results use current database settings and the production decision engine. No partner URL is opened, no tracking click is generated, and no settings are changed. Technical availability is not confirmation of affiliate permission, client onboarding or actual overseas connectivity.
      </p>
      {optionsError ? (
        <div role="alert" className="text-sm text-[#B42318] flex flex-wrap items-center gap-2">{optionsError}
          <button type="button" onClick={() => setReload(n => n + 1)} className="border px-3 py-1">Retry</button>
        </div>
      ) : !options ? <p role="status" className="text-sm text-[#5B6472]">Loading brokers and jurisdictions…</p> : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="text-xs font-semibold text-[#334155] space-y-1">
              Broker
              <select className={selectClass} value={brokerId} disabled={busy} onChange={e => { setBrokerId(Number(e.target.value)); clearResults(); }}>
                {options.brokers.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-[#334155] space-y-1">
              Requested research jurisdiction
              <select className={selectClass} value={requested} disabled={busy} onChange={e => { const code = e.target.value; setRequested(code); setVisitor(code); clearResults(); }}>
                {options.jurisdictions.map(j => <option key={j.id} value={j.iso2}>{j.name} ({j.iso2})</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-[#334155] space-y-1">
              Simulated visitor location
              <select className={selectClass} value={visitor} disabled={busy} onChange={e => { setVisitor(e.target.value); clearResults(); }}>
                {options.jurisdictions.map(j => <option key={j.id} value={j.iso2}>{j.name} ({j.iso2})</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <button type="button" onClick={() => void run(false)} disabled={busy || !valid} className="bg-[#0F1B2D] text-white px-4 py-2 text-sm font-semibold disabled:opacity-50">Test jurisdiction</button>
            <button type="button" onClick={() => void run(true)} disabled={busy || !brokerId || !options.jurisdictions.length} className="border border-[#365B78] text-[#0F1B2D] px-4 py-2 text-sm font-semibold disabled:opacity-50">Test all {options.jurisdictions.length} jurisdictions</button>
            {busy && <button type="button" onClick={() => { runId.current++; setBusy(false); }} className="border px-3 py-2 text-xs">Stop remaining tests</button>}
            {total > 0 && <p role="status" aria-live="polite" className="text-xs text-[#5B6472]">{rows.length} of {total} completed{busy ? '…' : rows.length < total ? ' (stopped)' : ''}</p>}
          </div>
          {rows.length > 0 && <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {[[available, 'Partner + redirect allowed', '#146C43'], [suppressed, 'No managed referral', '#B42318'], [discrepancies, 'Decision discrepancies', '#9A5B13'], [failed, 'Test errors', '#B42318']].map(([n, title, color]) =>
                <div key={String(title)} className="border border-[#E6E2DA] p-3"><div className="font-mono text-xl font-semibold" style={{ color: String(color) }}>{n}</div><div className="text-[#5B6472]">{title}</div></div>)}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse min-w-[720px]">
                <thead className="bg-[#F3F1EC] text-[#334155]">
                  <tr>{columns.map(column => {
                    const active = sort.key === column.key;
                    const Indicator = active ? (sort.direction === 'ascending' ? ArrowUp : ArrowDown) : ArrowUpDown;
                    return <th scope="col" key={column.key} aria-sort={active ? sort.direction : undefined} className="p-0">
                      <button type="button" title={column.description} onClick={() => changeSort(column.key)}
                        className={'flex w-full items-center justify-between gap-1.5 p-2.5 text-left font-semibold hover:bg-[#E6E2DA] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#365B78] ' + (active ? 'text-[#0F1B2D] bg-[#E6E2DA]' : '')}>
                        <span>{column.label}</span>
                        <Indicator aria-hidden="true" className={'w-3.5 h-3.5 shrink-0 ' + (active ? 'text-[#365B78]' : 'text-[#64748B]')} />
                      </button>
                    </th>;
                  })}</tr>
                </thead>
                <tbody>
                  {sorted.map(row => {
                    const r = row.result;
                    return <tr key={row.input.requestedCountry + '/' + row.input.visitorCountry} className="border-b border-[#E6E2DA] align-top">
                      <td className="p-2.5 font-semibold">{r?.requestedCountry.name ?? row.input.requestedCountry} / {r?.visitorCountry.iso2 ?? row.input.visitorCountry}</td>
                      {r ? <>
                        <td className={'p-2.5 ' + (r.cta === 'partner' ? 'text-[#146C43]' : 'text-[#5B6472]')}>{ctaLabel(r.cta)}</td>
                        <td className={'p-2.5 font-semibold ' + (r.redirect === 'allowed' ? 'text-[#146C43]' : 'text-[#B42318]')}>{label(r.redirect)}{r.discrepancy && <p className="text-[#9A5B13]">Check discrepancy</p>}</td>
                        <td className="p-2.5">{label(r.eligibility.requested.clientStatus)} / {label(r.eligibility.requested.affiliatePromotionStatus)}
                          {r.requestedCountry.id !== r.visitorCountry.id && <p className="text-[#5B6472] mt-1">Visitor: {label(r.eligibility.visitor.clientStatus)} / {label(r.eligibility.visitor.affiliatePromotionStatus)}</p>}
                        </td>
                        <td className="p-2.5 max-w-[380px]">
                          <details open={rows.length === 1 ? true : undefined}>
                            <summary className="cursor-pointer text-[#365B78] font-semibold">Decision details</summary>
                            <p className="mt-1 text-[#5B6472]">Global switch: {r.globalCommercialEnabled ? 'on' : 'off'} (the existing engine evaluates owner-enabled links independently; the emergency kill switch disables links).</p>
                            {r.reasons.map(reason => <p key={reason} className="mt-1 text-[#B42318]">{reason}</p>)}
                            {r.links.map(link => <div key={link.code} className="mt-2 border-t border-[#E6E2DA] pt-2 space-y-1">
                              <p className="font-semibold break-all">{link.code}{r.selectedReferralCode === link.code ? ' (selected)' : ''}</p>
                              <p>Link {link.enabled ? 'enabled' : 'disabled'} · Agreement {label(link.agreementStatus)} · Compliance {label(link.complianceStatus)} · Campaign {link.campaignEnabled ? 'on' : 'off'}</p>
                              <p>Direct redirect: {link.redirectAllowed ? 'allowed' : 'suppressed'}</p>
                              {link.destinationUrl && <p className="break-all font-mono text-[11px] select-text">Destination (not clickable): {link.destinationUrl}</p>}
                              {link.checks.map((check, index) => <p key={index} className={check.passed ? 'text-[#146C43]' : 'text-[#B42318]'}>{check.passed ? 'Pass' : 'Blocked'} — {check.check}: {check.detail}</p>)}
                            </div>)}
                            <p className="text-[#5B6472] mt-2">Evaluated {new Date(r.evaluatedAt).toLocaleString()}</p>
                          </details>
                        </td>
                      </> : <td colSpan={4} role="alert" className="p-2.5 text-[#B42318]">Test failed: {row.error}</td>}
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
          </>}
        </>
      )}
    </section>
  );
}
