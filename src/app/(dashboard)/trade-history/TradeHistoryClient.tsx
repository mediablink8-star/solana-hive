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

  const refresh = useCallback(async () => {
    try {
      const [history, agentDecisions, performance] = await Promise.all([
        api.getTradeHistory(), api.getDecisions(100), api.getPerformanceMetrics()
      ]);
      setTrades(history); setDecisions(agentDecisions); setMetrics(performance); setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load trading history');
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, [refresh]);

  const filtered = useMemo(() => filter === 'all' ? trades : trades.filter(t => t.status === filter), [trades, filter]);
  const pnl = metrics?.totalRealizedPnl ?? 0;
  const cards = [
    { label:'Total trades', value:String(metrics?.totalTrades ?? trades.length), color:'text-gradient-cyan' },
    { label:'Win rate', value:`${(metrics?.winRate ?? 0).toFixed(1)}%`, color:'text-green' },
    { label:'Realized P&L', value:`${pnl >= 0 ? '+' : ''}${pnl.toFixed(4)} SOL`, color:pnl >= 0 ? 'text-green' : 'text-red' },
    { label:'Winning', value:String(metrics?.winningTrades ?? 0), color:'text-green' },
    { label:'Losing', value:String(metrics?.losingTrades ?? 0), color:'text-red' }
  ];

  return (
    <div className="space-y-6 p-6 lg:p-8">
      <div className="flex items-center justify-between gap-4">
        <div><h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl">Trade History</h1><p className="text-hive-textDim mt-1">Recorded paper trades, realized P&amp;L and agent decisions</p></div>
        <button onClick={refresh} className="glass px-4 py-2 rounded-xl border border-hive-border/50 text-sm">Refresh</button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {cards.map(card => <div key={card.label} className="glass rounded-2xl border border-hive-border/50 p-5"><p className="text-hive-textDim text-xs font-mono uppercase tracking-wider">{card.label}</p><p className={`text-xl lg:text-2xl font-bold font-mono mt-2 ${card.color}`}>{card.value}</p></div>)}
      </div>

      {error && <div className="rounded-xl border border-red/30 bg-red/10 p-4 text-sm text-red">{error}</div>}

      <div className="glass rounded-2xl border border-hive-border/50 p-4 flex gap-2">
        {(['all','open','closed'] as Filter[]).map(value => <button key={value} onClick={()=>setFilter(value)} className={`px-4 py-2 rounded-xl text-sm capitalize ${filter===value?'bg-gradient-to-r from-cyan to-purple text-hive-bg font-semibold':'text-hive-textDim hover:text-hive-text'}`}>{value}</button>)}
      </div>

      <div className="glass rounded-2xl border border-hive-border/50 overflow-hidden">
        <div className="p-5 border-b border-hive-border/50"><h2 className="font-semibold text-hive-text">Paper trades</h2></div>
        {filtered.length === 0 ? <div className="p-12 text-center text-hive-textDim">No {filter === 'all' ? '' : filter + ' '}trades recorded yet. Open a paper position from Token Scanner to start.</div> :
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-hive-border/50 text-hive-textDim text-xs uppercase"><th className="p-4 text-left">Token</th><th className="p-4 text-right">Invested</th><th className="p-4 text-right">Entry price</th><th className="p-4 text-right">Exited qty</th><th className="p-4 text-right">Realized P&amp;L</th><th className="p-4 text-right">Status</th><th className="p-4 text-right">Opened</th></tr></thead><tbody>
            {filtered.map(trade => <tr key={trade.id} className="border-b border-hive-border/30"><td className="p-4"><div className="font-semibold text-hive-text">{trade.symbol || 'Token'}</div><div className="text-xs text-hive-textDim font-mono">{trade.mint.slice(0,6)}…{trade.mint.slice(-6)}</div></td><td className="p-4 text-right font-mono">{trade.sol_invested.toFixed(4)} SOL</td><td className="p-4 text-right font-mono">{trade.entry_price.toPrecision(5)}</td><td className="p-4 text-right font-mono">{(trade.exit_qty || 0).toFixed(5)}</td><td className={`p-4 text-right font-mono ${(trade.realized_pnl || 0)>=0?'text-green':'text-red'}`}>{(trade.realized_pnl || 0)>=0?'+':''}{(trade.realized_pnl || 0).toFixed(5)} SOL</td><td className="p-4 text-right"><span className={`px-2 py-1 rounded-full text-xs ${trade.status==='open'?'bg-cyan/10 text-cyan':'bg-hive-bgCardHover text-hive-textDim'}`}>{trade.status}</span></td><td className="p-4 text-right text-xs text-hive-textDim">{new Date(trade.created_at).toLocaleString()}</td></tr>)}
          </tbody></table></div>}
      </div>

      <div className="glass rounded-2xl border border-hive-border/50 overflow-hidden">
        <div className="p-5 border-b border-hive-border/50 flex justify-between"><h2 className="font-semibold text-hive-text">Agent decisions</h2><span className="text-xs text-hive-textDim">{decisions.length} records</span></div>
        {decisions.length === 0 ? <div className="p-8 text-center text-hive-textDim">Run analysis on a token to populate agent decisions.</div> :
          <div className="divide-y divide-hive-border/30">{decisions.slice(0,30).map(d=><div key={d.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-2 justify-between"><div><div className="text-hive-text font-medium">{d.agent} <span className="text-hive-textDim text-xs">· {d.mint.slice(0,6)}…{d.mint.slice(-6)}</span></div><p className="text-xs text-hive-textDim mt-1">{d.findings}</p></div><div className="flex items-center gap-3 text-xs"><span className={d.recommendation==='BUY'?'text-green':d.recommendation==='REJECT'?'text-red':'text-yellow'}>{d.recommendation}</span><span className="text-hive-textDim">{d.confidence}%</span></div></div>)}</div>}
      </div>
    </div>
  );
}
