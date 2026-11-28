'use client';

import React from 'react';
import { ArrowDownLeft, ArrowUpRight, History, Info } from 'lucide-react';
import { useReconciliation } from '@/hooks/useApi';

export default function TradeHistoryPage() {
  const { reconciliation, loading, error } = useReconciliation();
  const ledger = reconciliation?.ledger || [];
  return <div className="space-y-6">
    <div><h1 className="text-gradient-cyan font-display text-3xl font-bold">Trade History</h1><p className="mt-1 text-hive-textDim">Paper-trading ledger events recorded by the backend.</p></div>
    {error && <div className="rounded-xl border border-amber-300/20 bg-amber-300/[.05] p-4 text-sm text-amber-100">Ledger data could not be loaded from the backend.</div>}
    <div className="glass overflow-hidden rounded-2xl border border-hive-border/50">
      <div className="flex items-center justify-between border-b border-hive-border/50 px-5 py-4"><div><h2 className="font-semibold text-hive-text">Account ledger</h2><p className="mt-1 text-xs text-hive-textDim">Balance movements, not a complete order-level execution history</p></div><span className="font-mono text-xs text-hive-textDim">{ledger.length} events</span></div>
      {loading ? <div className="p-10 text-center text-sm text-hive-textDim">Loading ledger…</div> : ledger.length ? <div className="divide-y divide-hive-border/30">{[...ledger].reverse().map((entry, index) => { const incoming = entry.amount >= 0; return <div key={`${entry.created_at}-${index}`} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"><div className="flex items-center gap-3"><div className={incoming ? 'rounded-xl bg-green/10 p-2 text-green' : 'rounded-xl bg-red/10 p-2 text-red'}>{incoming ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}</div><div><p className="text-sm font-medium text-hive-text">{entry.type.replaceAll('_',' ').toUpperCase()}</p><p className="mt-1 text-xs text-hive-textDim">{new Date(entry.created_at).toLocaleString()}</p></div></div><div className="text-right"><p className={incoming ? 'font-mono text-sm text-green' : 'font-mono text-sm text-red'}>{incoming ? '+' : ''}{entry.amount.toFixed(6)} SOL</p><p className="mt-1 text-[10px] text-hive-textDim">Balance after: {entry.balance.toFixed(6)} SOL</p></div></div>; })}</div> : <div className="p-12 text-center"><History className="mx-auto mb-4 h-10 w-10 text-hive-textDim/40" /><h3 className="font-semibold text-hive-text">No ledger events recorded</h3><p className="mt-2 text-sm text-hive-textDim">Completed positions and order-level history are not currently exposed by the backend.</p></div>}
    </div>
    <div className="flex items-start gap-3 rounded-xl border border-cyan/20 bg-cyan/[.04] p-4"><Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan" /><p className="text-xs leading-5 text-hive-textDim">The current API ledger stores SOL balance movements but does not attach token symbols, order IDs, entry prices or realized P&amp;L. The interface does not invent those missing details.</p></div>
  </div>;
}
