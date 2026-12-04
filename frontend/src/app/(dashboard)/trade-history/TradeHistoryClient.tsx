'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import type { AgentDecision, PerformanceMetrics, Position } from '@/types';

type Filter = 'all' | 'open' | 'closed';

export default function TradeHistoryClient() {
  const [trades, setTrades] = useState<Position[]>([]);
  const [decisions, setDecisions] = useState<AgentDecision[]>([]);
  const [metrics, setMetrics] = useState<PerformanceMetrics | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [tradeRows, decisionRows, performance] = await Promise.all([
        api.getTradeHistory(),
        api.getDecisions(200),
        api.getPerformanceMetrics(),
      ]);
      setTrades(tradeRows);
      setDecisions(decisionRows);
      setMetrics(performance);
      setLastUpdated(new Date());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load trade history');
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = setInterval(() => void refresh(), 15000);
    return () => clearInterval(interval);
  }, [refresh]);

  const visibleTrades = useMemo(() => trades.filter((trade) =>
    filter === 'all' || trade.status === filter
  ), [trades, filter]);

  const tabs: Filter[] = ['all', 'open', 'closed'];

  return (
    <div className="hive-trade-history-page space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl">Trade History</h1>
          <p className="mt-1 text-hive-textDim">Persisted paper positions and recorded analysis decisions</p>
        </div>
        <div className="flex flex-wrap items-center gap-3"><span className="text-[10px] font-mono text-hive-textDim">{lastUpdated ? `UPDATED ${lastUpdated.toLocaleTimeString()}` : 'WAITING FOR DATA'}</span><button type="button" onClick={async () => { setRefreshing(true); try { await refresh(); } finally { setRefreshing(false); } }} disabled={refreshing} className="rounded-lg border border-hive-border/50 px-3 py-2 text-sm text-hive-text disabled:opacity-50">{refreshing ? 'Refreshing…' : 'Refresh history'}</button><span className="px-3 py-2 rounded-full glass border border-hive-border/50 text-xs font-mono text-cyan">REST POLLING · 15S</span></div>
      </header>

      {error && <div className="rounded-xl border border-red/30 p-4 text-sm text-red">{error}</div>}

      <div className="grid grid-cols-2 xl:grid-cols-5 gap-4">
        {[
          ['Positions', metrics ? String(metrics.totalTrades) : '—'],
          ['Win rate', metrics && (metrics.winningTrades + metrics.losingTrades) > 0 ? `${metrics.winRate.toFixed(1)}%` : '—'],
          ['Realized P&L', metrics && metrics.totalTrades > 0 ? `${metrics.totalRealizedPnl >= 0 ? '+' : ''}${metrics.totalRealizedPnl.toFixed(4)} SOL` : '—'],
          ['Winning', metrics ? String(metrics.winningTrades) : '—'],
          ['Losing', metrics ? String(metrics.losingTrades) : '—'],
        ].map(([label, value]) => <div key={label} className="glass rounded-2xl border border-hive-border/50 p-5">
          <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider">{label}</p>
          <p className="mt-2 text-xl font-bold font-mono text-hive-text">{value}</p>
        </div>)}
      </div>

      <section className="glass rounded-2xl border border-hive-border/50 overflow-hidden">
        <div className="p-5 border-b border-hive-border/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-semibold text-hive-text">Paper Positions</h2>
          <div className="flex gap-2">
            {tabs.map((tab) => <button key={tab} onClick={() => setFilter(tab)} className={`px-3 py-1.5 rounded-lg text-xs font-mono uppercase ${filter === tab ? 'bg-cyan/15 text-cyan border border-cyan/30' : 'text-hive-textDim border border-hive-border/40'}`}>{tab}</button>)}
          </div>
        </div>
        {visibleTrades.length ? <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-xs uppercase font-mono text-hive-textDim bg-hive-bg/40"><tr>
              <th className="p-4 text-left">Asset</th><th className="p-4 text-right">Quantity</th><th className="p-4 text-right">Entry</th><th className="p-4 text-right">Exit / Mark</th><th className="p-4 text-right">Realized P&L</th><th className="p-4 text-left">Status</th><th className="p-4 text-left">Opened</th>
            </tr></thead>
            <tbody>{visibleTrades.map((trade) => <tr key={trade.id} className="border-t border-hive-border/30">
              <td className="p-4"><b>{trade.symbol || trade.mint.slice(0, 8) + '…'}</b><p className="text-xs text-hive-textDim font-mono">{trade.mint.slice(0, 14)}…</p></td>
              <td className="p-4 text-right font-mono">{trade.qty.toFixed(5)}</td>
              <td className="p-4 text-right font-mono">{trade.entry_price.toPrecision(6)}</td>
              <td className="p-4 text-right font-mono">{trade.exit_price ? trade.exit_price.toPrecision(6) : trade.current_price ? trade.current_price.toPrecision(6) : '—'}</td>
              <td className={`p-4 text-right font-mono ${(trade.realized_pnl || 0) >= 0 ? 'text-green' : 'text-red'}`}>{trade.realized_pnl === undefined ? '—' : `${trade.realized_pnl >= 0 ? '+' : ''}${trade.realized_pnl.toFixed(5)} SOL`}</td>
              <td className="p-4"><span className="rounded-full px-2 py-1 text-xs font-mono border border-hive-border/50">{trade.status.toUpperCase()}</span></td>
              <td className="p-4 text-xs text-hive-textDim">{new Date(trade.created_at).toLocaleString()}</td>
            </tr>)}</tbody>
          </table>
        </div> : <div className="p-12 text-center text-hive-textDim">{trades.length ? 'No positions match this filter.' : 'No paper positions have been recorded by the backend.'}</div>}
      </section>

      <section className="glass rounded-2xl border border-hive-border/50 overflow-hidden">
        <div className="p-5 border-b border-hive-border/50 flex items-center justify-between">
          <h2 className="font-semibold text-hive-text">Recorded Decisions</h2>
          <span className="text-xs font-mono text-hive-textDim">{decisions.length} records</span>
        </div>
        {decisions.length ? <div className="divide-y divide-hive-border/30">
          {decisions.slice(0, 30).map((decision) => <div key={decision.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div><p className="text-sm font-medium text-hive-text">{decision.agent} · {decision.recommendation}</p><p className="text-xs font-mono text-hive-textDim">{decision.mint}</p><p className="text-xs text-hive-textDim mt-1">{decision.findings}</p></div>
            <div className="text-right"><p className="font-mono text-sm">{(decision.confidence * 100).toFixed(1)}%</p><p className="text-xs text-hive-textDim">{new Date(decision.created_at).toLocaleString()}</p></div>
          </div>)}
        </div> : <div className="p-10 text-center text-hive-textDim">No analysis decisions have been recorded.</div>}
      </section>
    </div>
  );
}
