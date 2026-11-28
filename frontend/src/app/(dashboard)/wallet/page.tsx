'use client';

import React from 'react';
import { ArrowDownLeft, ArrowUpRight, Wallet } from 'lucide-react';
import { usePortfolio, useReconciliation } from '@/hooks/useApi';

export default function WalletPage() {
  const { portfolio, loading: portfolioLoading } = usePortfolio();
  const { reconciliation, loading: ledgerLoading } = useReconciliation();
  const balance = portfolio?.config?.balance;
  const positions = portfolio?.openPositions || [];
  const deployed = positions.reduce((sum,p) => sum + (Number(p.sol_invested) || 0), 0);
  const ledger = reconciliation?.ledger || [];

  return <div className="space-y-6">
    <div><h1 className="text-gradient-cyan font-display text-3xl font-bold">Paper Wallet</h1><p className="mt-1 text-hive-textDim">Simulated portfolio balance and ledger. This is not an on-chain wallet.</p></div>
    <div className="rounded-2xl border border-cyan/20 bg-gradient-to-br from-cyan/[.08] via-transparent to-purple/[.08] p-6">
      <div className="flex items-center justify-between"><div><p className="text-xs font-mono uppercase tracking-wider text-hive-textDim">Available paper balance</p><p className="mt-3 font-mono text-4xl font-bold text-gradient-cyan">{balance == null ? (portfolioLoading ? '…' : '—') : `${balance.toFixed(4)} SOL`}</p></div><div className="rounded-2xl bg-cyan/10 p-4 text-cyan"><Wallet className="h-8 w-8" /></div></div>
      <div className="mt-7 grid grid-cols-2 gap-3"><div className="rounded-xl border border-hive-border/50 bg-black/10 p-4"><p className="text-xs text-hive-textDim">Deployed in open positions</p><p className="mt-2 font-mono text-xl text-hive-text">{deployed.toFixed(4)} SOL</p></div><div className="rounded-xl border border-hive-border/50 bg-black/10 p-4"><p className="text-xs text-hive-textDim">Open positions</p><p className="mt-2 font-mono text-xl text-hive-text">{positions.length}</p></div></div>
    </div>
    <div className="glass overflow-hidden rounded-2xl border border-hive-border/50">
      <div className="flex items-center justify-between border-b border-hive-border/50 px-5 py-4"><div><h2 className="font-semibold text-hive-text">Recent ledger activity</h2><p className="mt-1 text-xs text-hive-textDim">Paper balance movements reported by the backend</p></div><span className="font-mono text-xs text-hive-textDim">{ledger.length} events</span></div>
      {ledgerLoading ? <div className="p-8 text-center text-sm text-hive-textDim">Loading ledger…</div> : ledger.length ? <div className="divide-y divide-hive-border/30">{[...ledger].reverse().slice(0,12).map((entry,index) => <div key={`${entry.created_at}-${index}`} className="flex items-center justify-between gap-4 px-5 py-4"><div className="flex items-center gap-3"><div className={entry.amount >= 0 ? 'rounded-lg bg-green/10 p-2 text-green' : 'rounded-lg bg-red/10 p-2 text-red'}>{entry.amount >= 0 ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}</div><div><p className="text-sm font-medium text-hive-text">{entry.type.replaceAll('_',' ').toUpperCase()}</p><p className="mt-1 text-[10px] text-hive-textDim">{new Date(entry.created_at).toLocaleString()}</p></div></div><div className="text-right"><p className={entry.amount >= 0 ? 'font-mono text-sm text-green' : 'font-mono text-sm text-red'}>{entry.amount >= 0 ? '+' : ''}{entry.amount.toFixed(6)} SOL</p><p className="mt-1 text-[10px] text-hive-textDim">Balance {entry.balance.toFixed(6)} SOL</p></div></div>)}</div> : <p className="p-10 text-center text-sm text-hive-textDim">No paper wallet activity has been recorded.</p>}
    </div>
  </div>;
}
