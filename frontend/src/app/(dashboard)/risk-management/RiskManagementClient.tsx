'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, type SystemEvent } from '@/lib/api';
import type { AgentDecision, Portfolio, PortfolioReconciliation } from '@/types';

function sol(value: number | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(4)} SOL` : '—';
}

function Rule({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className="rounded-xl border border-hive-border/40 bg-hive-bg/30 p-4">
    <p className="text-xs font-mono uppercase tracking-wider text-hive-textDim">{label}</p>
    <p className="mt-2 text-2xl font-bold font-mono text-hive-text">{value}</p>
    <p className="mt-1 text-xs text-hive-textDim">{detail}</p>
  </div>;
}

export default function RiskManagementClient() {
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [reconciliation, setReconciliation] = useState<PortfolioReconciliation | null>(null);
  const [decisions, setDecisions] = useState<AgentDecision[]>([]);
  const [events, setEvents] = useState<SystemEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const [p, r, d, e] = await Promise.all([
        api.getPortfolio(),
        api.getPortfolioReconciliation(),
        api.getDecisions(200),
        api.getEvents(200),
      ]);
      setPortfolio(p);
      setReconciliation(r);
      setDecisions(d);
      setEvents(e);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load risk data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = setInterval(() => void refresh(), 15000);
    return () => clearInterval(interval);
  }, [refresh]);

  const config = portfolio?.config;
  const positions = portfolio?.openPositions || [];
  const initialCapital = config?.initial_balance || 0;
  const deployed = reconciliation?.openCost ?? 0;
  const exposurePct = initialCapital > 0 ? deployed / initialCapital * 100 : null;
  const rejected = decisions.filter((decision) => decision.recommendation === 'REJECT');
  const vetoEvents = events.filter((event) => event.type === 'risk_veto' || event.type === 'risk_vetoed');
  const breachedPosition = config && initialCapital > 0 && positions.some((position) => {
    const cost = position.sol_invested * (position.qty / (position.original_qty || position.qty || 1));
    return cost > initialCapital * config.max_alloc + 1e-8;
  });
  const breached = Boolean(config && reconciliation && (
    !reconciliation.reconciled || positions.length > config.max_positions || breachedPosition
  ));
  const statusLabel = !config || !reconciliation ? 'WAITING FOR DATA' : breached ? 'CHECK REQUIRED' : 'WITHIN CONFIGURED LIMITS';

  const positionRows = useMemo(() => positions.map((position) => ({
    ...position,
    currentExposure: position.sol_invested * (position.qty / (position.original_qty || position.qty || 1)),
  })), [positions]);

  return (
    <div className="space-y-6 p-4 sm:p-8">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl">Risk Management</h1>
          <p className="mt-1 text-hive-textDim">Configured paper-trading limits, real positions, and recorded veto events</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="px-3 py-2 rounded-full glass border border-hive-border/50 text-xs font-mono text-cyan">BACKEND DATA</span>
          <button onClick={() => void refresh()} className="px-3 py-2 rounded-lg border border-hive-border/50 text-sm text-hive-text">Refresh</button>
        </div>
      </header>

      {error && <div className="rounded-xl border border-red/30 p-4 text-sm text-red">{error}</div>}

      <section className={`rounded-2xl border p-5 ${breached ? 'bg-red/10 border-red/30' : 'bg-hive-bgCardHover/40 border-hive-border/50'}`}>
        <p className="text-xs font-mono uppercase tracking-wider text-hive-textDim">Risk check derived from current backend state</p>
        <h2 className={`mt-2 text-xl font-bold ${breached ? 'text-red' : 'text-hive-text'}`}>{statusLabel}</h2>
        <p className="mt-1 text-sm text-hive-textDim">
          {reconciliation ? reconciliation.reconciled ? 'Paper ledger reconciles against the configured starting balance.' : 'Paper ledger does not reconcile with the configured starting balance.' : loading ? 'Loading portfolio and ledger state…' : 'Risk state unavailable.'}
        </p>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Rule label="Deployed capital" value={reconciliation ? sol(deployed) : '—'} detail={exposurePct === null ? 'Starting capital unavailable' : `${exposurePct.toFixed(2)}% of starting paper capital`} />
        <Rule label="Open positions" value={config ? `${positions.length} / ${config.max_positions}` : '—'} detail={config ? `${Math.max(0, config.max_positions - positions.length)} slots available` : 'Waiting for portfolio config'} />
        <Rule label="Rejected recommendations" value={String(rejected.length)} detail="Recorded REJECT decisions only" />
        <Rule label="Risk veto events" value={String(vetoEvents.length)} detail="Recorded backend veto events only" />
      </section>

      <section className="glass rounded-2xl border border-hive-border/50 overflow-hidden">
        <div className="p-5 border-b border-hive-border/50"><h2 className="font-semibold text-hive-text">Configured Risk Limits</h2></div>
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <Rule label="Maximum positions" value={config ? String(config.max_positions) : '—'} detail="Concurrent open paper positions" />
          <Rule label="Maximum allocation" value={config ? `${(config.max_alloc * 100).toFixed(1)}%` : '—'} detail="Per-position cap against initial paper capital" />
          <Rule label="Stop-loss threshold" value={config ? `${(config.stop_loss * 100).toFixed(1)}%` : '—'} detail="Configured threshold; automatic exit is not claimed" />
          <Rule label="Take-profit threshold" value={config ? `${(config.take_profit * 100).toFixed(1)}%` : '—'} detail="Configured threshold; automatic exit is not claimed" />
        </div>
      </section>

      <section className="glass rounded-2xl border border-hive-border/50 overflow-hidden">
        <div className="p-5 border-b border-hive-border/50 flex items-center justify-between gap-3"><h2 className="font-semibold text-hive-text">Position Risk Monitor</h2><span className="text-xs font-mono text-hive-textDim">{positions.length} open</span></div>
        {positionRows.length ? <div className="divide-y divide-hive-border/30">
          {positionRows.map((position) => {
            const withinCap = Boolean(config && initialCapital > 0 && position.currentExposure <= initialCapital * config.max_alloc + 1e-8);
            return <div key={position.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div><p className="font-medium text-hive-text">{position.symbol || position.mint.slice(0, 10)}</p><p className="text-xs text-hive-textDim font-mono">{position.mint}</p></div>
              <div><p className="text-xs text-hive-textDim">Cost basis</p><p className="font-mono text-sm">{sol(position.currentExposure)}</p></div>
              <div><p className="text-xs text-hive-textDim">Unrealized P&L</p><p className={`font-mono text-sm ${(position.unrealized_pnl || 0) >= 0 ? 'text-green' : 'text-red'}`}>{sol(position.unrealized_pnl)}</p></div>
              <span className={`px-2 py-1 rounded-full text-xs font-mono border ${withinCap ? 'border-green/30 text-green' : 'border-red/30 text-red'}`}>{withinCap ? 'WITHIN CAP' : 'CHECK EXPOSURE'}</span>
            </div>;
          })}
        </div> : <div className="p-10 text-center text-hive-textDim">{loading ? 'Loading positions…' : 'No open paper positions are currently recorded.'}</div>}
      </section>

      <section className="glass rounded-2xl border border-hive-border/50 overflow-hidden">
        <div className="p-5 border-b border-hive-border/50 flex items-center justify-between gap-3"><h2 className="font-semibold text-hive-text">Risk Veto History</h2><span className="text-xs font-mono text-hive-textDim">{vetoEvents.length} recorded events</span></div>
        {vetoEvents.length ? <div className="divide-y divide-hive-border/30">
          {vetoEvents.map((event) => <div key={event.id} className="p-4"><p className="text-sm text-hive-text">{event.type.replace(/_/g, ' ').toUpperCase()}</p><p className="text-xs text-hive-textDim mt-1">{new Date(event.created_at).toLocaleString()}</p><pre className="mt-2 text-xs text-hive-textDim whitespace-pre-wrap">{JSON.stringify(event.payload, null, 2)}</pre></div>)}
        </div> : <div className="p-10 text-center text-hive-textDim">No risk-veto events have been recorded. This is not evidence that every token passed analysis.</div>}
      </section>

      <p className="text-xs text-hive-textDim">Paper mode only. No live trading kill switch or on-chain execution control is connected in this deployment.</p>
    </div>
  );
}
