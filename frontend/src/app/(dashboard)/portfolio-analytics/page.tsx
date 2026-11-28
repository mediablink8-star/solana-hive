'use client';

import React from 'react';
import { Activity, Bot, CheckCircle2, ShieldAlert, Wallet } from 'lucide-react';
import { useAgents, useDecisions, usePortfolio } from '@/hooks/useApi';

const Stat = ({ label, value, note, icon: Icon }: { label: string; value: string; note: string; icon: React.ComponentType<{ className?: string }> }) => (
  <div className="glass rounded-2xl border border-hive-border/50 p-5">
    <div className="flex items-start justify-between"><div><p className="text-xs font-mono uppercase tracking-wider text-hive-textDim">{label}</p><p className="mt-2 text-3xl font-bold font-mono text-hive-text">{value}</p><p className="mt-1 text-xs text-hive-textDim">{note}</p></div><div className="rounded-xl border border-cyan/20 bg-cyan/10 p-3 text-cyan"><Icon className="h-5 w-5" /></div></div>
  </div>
);

export default function PortfolioAnalyticsPage() {
  const { decisions, loading: decisionsLoading } = useDecisions();
  const { agents } = useAgents();
  const { portfolio } = usePortfolio();
  const buys = decisions.filter(d => d.recommendation === 'BUY').length;
  const holds = decisions.filter(d => d.recommendation === 'HOLD').length;
  const rejects = decisions.filter(d => d.recommendation === 'REJECT').length;
  const deployed = (portfolio?.openPositions || []).reduce((sum, p) => sum + (Number(p.sol_invested) || 0), 0);
  const counts = agents.map(agent => ({ ...agent, total: decisions.filter(d => d.agent === agent.name).length, buy: decisions.filter(d => d.agent === agent.name && d.recommendation === 'BUY').length })).sort((a,b) => b.total - a.total);

  return <div className="space-y-6">
    <div><h1 className="text-gradient-cyan font-display text-3xl font-bold">Portfolio Analytics</h1><p className="mt-1 text-hive-textDim">Verified decision activity and portfolio allocation. Return statistics are not exposed by the current backend.</p></div>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Stat label="Recorded decisions" value={decisionsLoading ? '…' : String(decisions.length)} note="Backend decision records" icon={Activity} />
      <Stat label="BUY recommendations" value={String(buys)} note="Not a measure of profitable trades" icon={CheckCircle2} />
      <Stat label="HOLD / REJECT" value={`${holds} / ${rejects}`} note="Recorded recommendation mix" icon={ShieldAlert} />
      <Stat label="Capital deployed" value={`${deployed.toFixed(4)} SOL`} note="Open position cost basis" icon={Wallet} />
    </div>
    <div className="glass overflow-hidden rounded-2xl border border-hive-border/50">
      <div className="border-b border-hive-border/50 px-5 py-4"><h2 className="font-semibold text-hive-text">Agent decision activity</h2><p className="mt-1 text-xs text-hive-textDim">Counts are derived from recorded recommendations, not predictive accuracy.</p></div>
      <div className="divide-y divide-hive-border/30">
        {counts.map(agent => <div key={agent.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div className="flex items-center gap-3"><div className="rounded-xl bg-cyan/10 p-2 text-cyan"><Bot className="h-4 w-4" /></div><div><p className="text-sm font-medium text-hive-text">{agent.name}</p><p className="text-xs text-hive-textDim">{agent.role}</p></div></div><div className="flex gap-6 text-right"><div><p className="font-mono text-lg text-hive-text">{agent.total}</p><p className="text-[10px] text-hive-textDim">Decisions</p></div><div><p className="font-mono text-lg text-green">{agent.buy}</p><p className="text-[10px] text-hive-textDim">BUY signals</p></div></div></div>)}
        {counts.length === 0 && <p className="px-5 py-10 text-center text-sm text-hive-textDim">No agent records available yet.</p>}
      </div>
    </div>
    <div className="glass rounded-2xl border border-amber-300/20 bg-amber-300/[.04] p-5"><p className="text-sm font-semibold text-amber-100">Performance metrics unavailable</p><p className="mt-1 text-xs leading-5 text-hive-textDim">The current API does not provide realized P&amp;L, win rate, drawdown, profit factor, Sharpe ratio or equity history. These are intentionally left blank rather than filled with fabricated demo values.</p></div>
  </div>;
}
