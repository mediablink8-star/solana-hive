'use client';

import React from 'react';
import { Database, FileText, Clock3, RefreshCw, ShieldAlert } from 'lucide-react';
import { useValidation } from '@/hooks/useApi';

function Counter({ label, value, note, icon: Icon }: { label: string; value: string; note: string; icon: React.ComponentType<{ className?: string }> }) {
  return <div className="glass rounded-2xl border border-hive-border/50 p-5"><div className="flex items-start justify-between"><div><p className="text-xs font-mono uppercase tracking-wider text-hive-textDim">{label}</p><p className="mt-2 font-mono text-3xl font-bold text-hive-text">{value}</p><p className="mt-1 text-xs text-hive-textDim">{note}</p></div><div className="rounded-xl border border-cyan/20 bg-cyan/10 p-3 text-cyan"><Icon className="h-5 w-5" /></div></div></div>;
}

export default function ValidationProgressPage() {
  const { status, report, loading, error, refetch } = useValidation();
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-gradient-cyan font-display text-3xl font-bold">Validation & Data Integrity</h1><p className="mt-1 text-hive-textDim">Backend counters and experiment metadata. These are not proof that the underlying records have been independently validated.</p></div><button onClick={refetch} className="flex items-center gap-2 rounded-lg border border-hive-border/50 px-4 py-2 text-sm text-hive-textMuted hover:border-cyan/40 hover:text-cyan"><RefreshCw className="h-4 w-4" /> Refresh</button></div>
    {error && <div className="rounded-xl border border-amber-300/20 bg-amber-300/[.05] p-4 text-sm text-amber-100">One or more validation endpoints could not be reached.</div>}
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Counter label="Tracked tokens" value={report ? String(report.tokens) : loading ? '…' : '—'} note="Token records in backend database" icon={Database} />
      <Counter label="Decision records" value={report ? String(report.decisions) : loading ? '…' : '—'} note="Stored agent recommendations" icon={FileText} />
      <Counter label="Position records" value={report ? String(report.positions) : loading ? '…' : '—'} note="Open and closed position rows" icon={Database} />
      <Counter label="Report timestamp" value={report ? new Date(report.generatedAt).toLocaleTimeString() : loading ? '…' : '—'} note="Most recent API report response" icon={Clock3} />
    </div>
    <div className="glass rounded-2xl border border-hive-border/50 p-5"><h2 className="font-semibold text-hive-text">Experiment metadata</h2><div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2"><div><p className="text-xs text-hive-textDim">Experiment start</p><p className="mt-1 font-mono text-sm text-hive-text">{status?.start ? new Date(status.start).toLocaleString() : 'Not available'}</p></div><div><p className="text-xs text-hive-textDim">API status timestamp</p><p className="mt-1 font-mono text-sm text-hive-text">{status?.now ? new Date(status.now).toLocaleString() : 'Not available'}</p></div></div></div>
    <div className="flex items-start gap-3 rounded-xl border border-amber-300/20 bg-amber-300/[.04] p-5"><ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-200" /><div><h2 className="text-sm font-semibold text-amber-100">Validation pipeline not implemented</h2><p className="mt-1 text-sm leading-6 text-hive-textDim">The current API reports record counts and timestamps only. It does not expose token metadata verification, price-feed checks, decision-outcome matching, on-chain reconciliation, or audit validation results. No progress steps are marked complete without evidence.</p></div></div>
  </div>;
}
