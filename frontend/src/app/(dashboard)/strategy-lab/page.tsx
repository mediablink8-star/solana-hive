'use client';

import React from 'react';
import { FlaskConical, Info } from 'lucide-react';
import { usePerformance } from '@/hooks/useApi';

export default function StrategyLabPage() {
  const { strategyPerformance, loading, error } = usePerformance();
  return <div className="space-y-6">
    <div><h1 className="text-gradient-cyan font-display text-3xl font-bold">Strategy Lab</h1><p className="mt-1 text-hive-textDim">Strategy results returned by the backend. Strategy creation and backtesting are not currently exposed by its API.</p></div>
    {error && <div className="rounded-xl border border-amber-300/20 bg-amber-300/[.05] p-4 text-sm text-amber-100">Strategy performance endpoint is unavailable.</div>}
    {loading ? <div className="glass rounded-2xl border border-hive-border/50 p-10 text-center text-sm text-hive-textDim">Loading strategy data…</div> : strategyPerformance.length ? <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{strategyPerformance.map(strategy => <div key={strategy.name} className="glass rounded-2xl border border-hive-border/50 p-5"><div className="flex items-center gap-3"><div className="rounded-xl bg-cyan/10 p-3 text-cyan"><FlaskConical className="h-5 w-5" /></div><h2 className="font-semibold text-hive-text">{strategy.name}</h2></div><div className="mt-5 grid grid-cols-2 gap-4"><div><p className="text-xs text-hive-textDim">Trades</p><p className="font-mono text-xl text-hive-text">{strategy.totalTrades}</p></div><div><p className="text-xs text-hive-textDim">Win rate</p><p className="font-mono text-xl text-hive-text">{strategy.winRate}%</p></div></div></div>)}</div> : <div className="glass rounded-2xl border border-hive-border/50 p-10 text-center"><div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan/20 bg-cyan/10 text-cyan"><FlaskConical className="h-7 w-7" /></div><h2 className="text-lg font-semibold text-hive-text">No strategy results yet</h2><p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-hive-textDim">The current backend returns an empty strategy-performance dataset and has no strategy builder or backtest endpoints. This page will populate when those capabilities are implemented.</p><div className="mt-5 inline-flex items-center gap-2 rounded-full border border-amber-300/20 bg-amber-300/[.05] px-3 py-2 text-xs text-amber-100"><Info className="h-4 w-4" /> No sample results are being presented as real trades</div></div>}
  </div>;
}
