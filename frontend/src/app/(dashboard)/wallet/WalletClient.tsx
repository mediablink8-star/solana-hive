'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import type { Portfolio, PortfolioReconciliation } from '@/types';
import PhantomWalletButton from '@/components/Wallet/PhantomWalletButton';

function usd(value: number | undefined, rate: number | null) {
  return typeof value === 'number' && Number.isFinite(value) && rate && Number.isFinite(rate) ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value * rate) : 'USD quote unavailable';
}

function sol(value: number | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? `${value >= 0 ? '' : '−'}${Math.abs(value).toFixed(4)} SOL` : '—';
}

function LimitBar({ label, value, max, suffix = '' }: { label: string; value: number; max: number; suffix?: string }) {
  const percentage = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-hive-textDim">{label}</span>
        <span className="font-mono text-hive-text">{value}{suffix}</span>
      </div>
      <div className="h-2 rounded-full bg-hive-bg/60 overflow-hidden">
        <div className="h-full rounded-full bg-cyan transition-all" style={{ width: `${percentage}%` }} />
      </div>
    </div>
  );
}

export default function WalletClient() {
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [reconciliation, setReconciliation] = useState<PortfolioReconciliation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [solUsd, setSolUsd] = useState<number | null>(null);
  const [solUsdUpdatedAt, setSolUsdUpdatedAt] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [portfolioData, ledgerData] = await Promise.all([
        api.getPortfolio(),
        api.getPortfolioReconciliation(),
      ]);
      setPortfolio(portfolioData);
      setReconciliation(ledgerData);
      try {
        const quote = await api.getSolUsdQuote();
        setSolUsd(Number.isFinite(quote.usd) && quote.usd > 0 ? quote.usd : null);
        setSolUsdUpdatedAt(quote.updatedAt || null);
      } catch {
        setSolUsd(null);
        setSolUsdUpdatedAt(null);
      }
      setLastUpdated(new Date());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load paper wallet data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = setInterval(() => void refresh(), 15000);
    return () => clearInterval(interval);
  }, [refresh]);

  const positions = portfolio?.openPositions || [];
  const config = portfolio?.config;
  const invested = reconciliation?.openCost ?? positions.reduce((sum, p) => sum + p.sol_invested, 0);
  const marketValue = reconciliation?.openMarketValue ?? positions.reduce((sum, p) => sum + (p.market_value ?? p.sol_invested + (p.unrealized_pnl || 0)), 0);
  const unrealizedPnl = positions.reduce((sum, p) => sum + (p.unrealized_pnl || 0), 0);
  const equity = config ? config.balance + marketValue : null;
  const ledger = useMemo(() => reconciliation?.ledger || [], [reconciliation]);

  return (
    <div className="hive-paper-wallet-page space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl">Paper Wallet</h1>
          <p className="mt-1 text-hive-textDim">Actual backend balance, open paper positions, and ledger entries</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="px-3 py-2 rounded-full glass border border-hive-border/50 text-xs font-mono text-cyan">PAPER ONLY</span>
          <span className="px-3 py-2 rounded-full glass border border-hive-border/50 text-xs font-mono text-hive-textDim">{lastUpdated ? `UPDATED ${lastUpdated.toLocaleTimeString()}` : 'WAITING FOR DATA'}</span>
          <span className="px-3 py-2 rounded-full glass border border-hive-border/50 text-xs font-mono text-hive-textDim">{solUsd ? `1 SOL = ${usd(1, solUsd)}` : 'SOL/USD QUOTE UNAVAILABLE'}</span>
          {solUsdUpdatedAt && <span className="px-3 py-2 rounded-full glass border border-hive-border/50 text-[10px] font-mono text-hive-textDim">QUOTE {new Date(solUsdUpdatedAt).toLocaleTimeString()}</span>}
          <span className="px-3 py-2 rounded-full glass border border-hive-border/50 text-xs font-mono text-hive-textDim">REST POLLING · 15S</span>
          <button type="button" onClick={async () => { setRefreshing(true); try { await refresh(); } finally { setRefreshing(false); } }} disabled={refreshing} className="px-3 py-2 rounded-lg border border-hive-border/50 text-sm text-hive-text disabled:opacity-50">{refreshing ? 'Refreshing…' : 'Refresh'}</button>
        </div>
      </header>

      {error && <div className="rounded-xl border border-red/30 p-4 text-sm text-red">{error}</div>}

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          ['Total paper equity', equity, 'Cash + current marked positions'],
          ['Available balance', config?.balance, 'Unallocated paper SOL'],
          ['Open position value', reconciliation ? marketValue : undefined, `${positions.length} open positions`],
          ['Unrealized P&L', positions.length ? unrealizedPnl : undefined, 'Only marked open positions'],
        ].map(([label, amount, detail]) => <div key={label} className="glass rounded-2xl border border-hive-border/50 p-5">
          <p className="text-xs font-mono uppercase tracking-wider text-hive-textDim">{label}</p>
          <p className="mt-2 text-2xl font-bold font-mono text-hive-text">{typeof amount === 'number' ? sol(amount) : '—'}</p>
          <p className="mt-1 text-sm font-mono text-cyan">{typeof amount === 'number' ? usd(amount, solUsd) : '—'}</p>
          <p className="mt-1 text-xs text-hive-textDim">{detail}</p>
        </div>)}
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 glass rounded-2xl border border-hive-border/50 overflow-hidden">
          <div className="p-5 border-b border-hive-border/50 flex items-center justify-between gap-3">
            <div><h2 className="font-semibold text-hive-text">Paper Ledger</h2><p className="text-xs text-hive-textDim mt-1">Transactions recorded by the backend</p></div>
            <span className="text-xs font-mono text-hive-textDim">{ledger.length} entries</span>
          </div>
          {ledger.length ? <div className="divide-y divide-hive-border/30">
            {ledger.slice().reverse().slice(0, 30).map((entry) => (
              <div key={entry.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-hive-text">{entry.type.replace(/_/g, ' ').toUpperCase()}</p>
                  <p className="mt-1 text-xs text-hive-textDim">{new Date(entry.created_at).toLocaleString()}</p>
                </div>
                <div className="text-right">
                  <p className={`font-mono text-sm ${entry.amount >= 0 ? 'text-green' : 'text-red'}`}>{sol(entry.amount)}</p>
                  <p className="text-xs font-mono text-cyan">{usd(entry.amount, solUsd)}</p>
                  <p className="text-xs text-hive-textDim">Balance after: {sol(entry.balance)}</p>
                  <p className="text-[11px] font-mono text-hive-textDim">{usd(entry.balance, solUsd)} after</p>
                </div>
              </div>
            ))}
          </div> : <div className="p-12 text-center text-hive-textDim">{loading ? 'Loading ledger…' : 'No paper transactions have been recorded yet.'}</div>}
        </div>

        <div className="space-y-6">
          <div className="glass rounded-2xl border border-hive-border/50 p-5">
            <h2 className="font-semibold text-hive-text mb-4">Wallet Configuration</h2>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between gap-3"><span className="text-hive-textDim">Starting capital</span><b className="font-mono">{config ? sol(config.initial_balance) : '—'}</b></div>
              <div className="flex justify-between gap-3"><span className="text-hive-textDim">Current equity</span><b className="font-mono">{equity === null ? '—' : sol(equity)}</b><small className="block font-mono text-cyan">{equity === null ? '—' : usd(equity, solUsd)}</small></div>
              <div className="flex justify-between gap-3"><span className="text-hive-textDim">Position slots</span><b className="font-mono">{config ? `${positions.length} / ${config.max_positions}` : '—'}</b></div>
              <div className="flex justify-between gap-3"><span className="text-hive-textDim">Max allocation</span><b className="font-mono">{config ? `${(config.max_alloc * 100).toFixed(1)}%` : '—'}</b></div>
              <div className="flex justify-between gap-3"><span className="text-hive-textDim">Stop loss</span><b className="font-mono">{config ? `${(config.stop_loss * 100).toFixed(1)}%` : '—'}</b></div>
              <div className="flex justify-between gap-3"><span className="text-hive-textDim">Take profit</span><b className="font-mono">{config ? `${(config.take_profit * 100).toFixed(1)}%` : '—'}</b></div>
            </div>
            <div className="mt-5 pt-4 border-t border-hive-border/40 flex items-center justify-between">
              <span className="text-sm text-hive-textDim">Ledger reconciliation</span>
              <span className={`text-xs font-mono ${reconciliation?.reconciled ? 'text-green' : reconciliation ? 'text-red' : 'text-hive-textDim'}`}>{reconciliation ? reconciliation.reconciled ? 'BALANCED' : 'MISMATCH' : 'UNKNOWN'}</span>
            </div>
          </div>

          <div className="glass rounded-2xl border border-hive-border/50 p-5">
            <h2 className="font-semibold text-hive-text mb-4">Risk Limits</h2>
            <div className="space-y-4">
              <LimitBar label="Allocation cap" value={config ? config.max_alloc * 100 : 0} max={100} suffix="%" />
              <LimitBar label="Stop loss" value={config ? config.stop_loss * 100 : 0} max={100} suffix="%" />
              <LimitBar label="Take profit" value={config ? config.take_profit * 100 : 0} max={100} suffix="%" />
              <LimitBar label="Position slots used" value={positions.length} max={config?.max_positions || 1} />
            </div>
          </div>
        </div>
      </section>

      <section className="glass rounded-2xl border border-hive-border/50 p-5">
        <h2 className="font-semibold text-hive-text">Optional Phantom Connection</h2>
        <p className="mt-1 mb-4 text-sm text-hive-textDim">This connects a real wallet separately. It does not change the paper balance or enable live execution.</p>
        <PhantomWalletButton />
      </section>

      <p className="text-xs text-hive-textDim">No real deposits, withdrawals, or on-chain trades are performed by this paper wallet. Values above come from the backend ledger and current market marks. USD equivalents use the backend SOL/USD reference quote, cached for up to 30 minutes; if the provider cannot supply a valid quote, USD is shown as unavailable rather than estimated.</p>
    </div>
  );
}
