'use client';

import React from 'react';
import { AlertTriangle, ShieldCheck, SlidersHorizontal, Wallet } from 'lucide-react';
import { usePortfolio } from '@/hooks/useApi';

function Rule({ label, value, description }: { label: string; value: string; description: string }) {
  return <div className="rounded-xl border border-hive-border/50 bg-hive-bg/40 p-4"><p className="text-xs font-mono uppercase tracking-wider text-hive-textDim">{label}</p><p className="mt-2 text-2xl font-bold font-mono text-hive-text">{value}</p><p className="mt-1 text-xs text-hive-textDim">{description}</p></div>;
}

export default function RiskManagementPage() {
  const { portfolio, loading, error } = usePortfolio();
  const config = portfolio?.config;
  const positions = portfolio?.openPositions || [];
  const deployed = positions.reduce((sum,p) => sum + (Number(p.sol_invested) || 0), 0);

  return <div className="space-y-6">
    <div><h1 className="text-gradient-cyan font-display text-3xl font-bold">Risk Management</h1><p className="mt-1 text-hive-textDim">Configured portfolio limits reported by the backend. These settings are read-only in this dashboard.</p></div>
    {error && <div className="rounded-xl border border-amber-300/20 bg-amber-300/[.05] p-4 text-sm text-amber-100">Backend risk configuration could not be loaded.</div>}
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Rule label="Maximum positions" value={config ? String(config.max_positions) : loading ? '…' : '—'} description="Configured concurrent position limit" />
      <Rule label="Allocation per position" value={config ? `${(config.max_alloc * 100).toFixed(1)}%` : loading ? '…' : '—'} description="Configured maximum portfolio allocation" />
      <Rule label="Stop loss" value={config ? `${(config.stop_loss * 100).toFixed(1)}%` : loading ? '…' : '—'} description="Configured stop-loss threshold" />
      <Rule label="Take profit" value={config ? `${(config.take_profit * 100).toFixed(1)}%` : loading ? '…' : '—'} description="Configured take-profit threshold" />
    </div>
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="glass rounded-2xl border border-hive-border/50 p-5"><div className="mb-4 flex items-center gap-2"><SlidersHorizontal className="h-5 w-5 text-cyan" /><h2 className="font-semibold text-hive-text">Current exposure</h2></div><div className="space-y-4"><div className="flex items-center justify-between border-b border-hive-border/30 pb-3"><span className="text-sm text-hive-textDim">Open positions</span><span className="font-mono text-hive-text">{positions.length} / {config?.max_positions ?? '—'}</span></div><div className="flex items-center justify-between border-b border-hive-border/30 pb-3"><span className="text-sm text-hive-textDim">Capital deployed</span><span className="font-mono text-hive-text">{deployed.toFixed(4)} SOL</span></div><div className="flex items-center justify-between"><span className="text-sm text-hive-textDim">Available balance</span><span className="font-mono text-hive-text">{config ? `${config.balance.toFixed(4)} SOL` : '—'}</span></div></div></div>
      <div className="glass rounded-2xl border border-amber-300/20 bg-amber-300/[.04] p-5"><div className="mb-3 flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-amber-200" /><h2 className="font-semibold text-amber-100">Risk visibility limits</h2></div><p className="text-sm leading-6 text-hive-textDim">The backend currently exposes portfolio limits and open positions, but not portfolio VaR, token correlation, liquidity-at-risk, leverage, or a full risk-event history. Those values are not estimated or invented here.</p><div className="mt-4 flex items-center gap-2 text-xs text-emerald-300"><ShieldCheck className="h-4 w-4" /> Configuration shown directly from API</div></div>
    </div>
  </div>;
}
