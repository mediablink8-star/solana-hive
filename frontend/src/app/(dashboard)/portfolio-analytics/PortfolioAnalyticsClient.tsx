'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import type { PerformanceMetrics, Snapshot } from '@/types';
import { usePortfolio } from '@/hooks/useApi';
import { GlassPanel, MetricCard } from '@/components/UI';
import { EquityCurveChart, PositionAllocationChart } from '@/components/Charts';

const COLORS = ['#00e5ff', '#b87dff', '#00ff88', '#ff8800', '#ff3366', '#ffd700'];

export default function PortfolioAnalyticsClient() {
  const { positions, portfolioConfig } = usePortfolio();
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [metrics, setMetrics] = useState<PerformanceMetrics | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [snapshotRows, performance] = await Promise.all([
        api.getSnapshots(),
        api.getPerformanceMetrics(),
      ]);
      setSnapshots(snapshotRows);
      setMetrics(performance);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load portfolio analytics');
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = setInterval(() => void refresh(), 15000);
    return () => clearInterval(interval);
  }, [refresh]);

  const equityData = useMemo(() => snapshots
    .filter((snapshot) => (snapshot.unpricedPositions ?? 0) === 0 && Number.isFinite(snapshot.equity))
    .map((snapshot) => ({
      timestamp: snapshot.ts,
      equity: snapshot.equity as number,
      drawdown: (snapshot.drawdown || 0) * 100,
      pnl: snapshot.pnl ?? 0,
    })), [snapshots]);

  const totalInvested = positions.reduce((sum, position) => sum + position.sol_invested * (position.qty / ((position as any).original_qty || position.qty || 1)), 0);
  const unpricedPositionCount = positions.filter(position => position.mark_status === 'unavailable' || position.market_value === null || position.market_value === undefined).length;
  const allocationData = useMemo(() => positions
    .filter(position => position.mark_status !== 'unavailable' && typeof position.market_value === 'number')
    .map((position, index) => ({
      mint: position.mint,
      symbol: position.symbol || position.mint.slice(0, 6),
      value: position.market_value as number,
      pnl: position.unrealized_pnl || 0,
      pnlPct: position.unrealized_pnl_pct || 0,
      color: COLORS[index % COLORS.length],
    })), [positions]);

  const cashBalance = portfolioConfig?.balance;
  const marketValue = positions.reduce((sum, position) => sum + (position.market_value ?? 0), 0);
  const totalEquity = typeof cashBalance === 'number' && unpricedPositionCount === 0 ? cashBalance + marketValue : null;
  const totalPnl = metrics && metrics.unrealizedComplete !== false && metrics.totalUnrealizedPnl !== null
    ? metrics.totalRealizedPnl + metrics.totalUnrealizedPnl : null;

  return (
    <div className="space-y-6 lg:space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl">Portfolio Analytics</h1>
          <p className="mt-1 text-hive-textDim">Realized results, live position marks, and recorded equity snapshots</p>
        </div>
        <span className="px-3 py-2 rounded-full glass border border-hive-border/50 text-xs font-mono text-cyan">BACKEND DATA · 15S REFRESH</span>
      </header>

      {error && <div className="rounded-xl border border-red/30 p-4 text-sm text-red">{error}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard label="Portfolio Equity" value={totalEquity === null ? '—' : `${totalEquity.toFixed(4)} SOL`} change={cashBalance === undefined ? 'Portfolio unavailable' : `${cashBalance.toFixed(4)} SOL cash + marked positions`} trend="neutral" glow="cyan" />
        <MetricCard label="Realized + Unrealized P&L" value={totalPnl === null ? 'Incomplete' : `${totalPnl >= 0 ? '+' : ''}${totalPnl.toFixed(4)} SOL`} change={metrics?.unrealizedComplete === false ? `${metrics.unpricedPositions ?? unpricedPositionCount} positions lack fresh marks` : metrics ? `${metrics.totalTrades} recorded positions` : 'Awaiting performance endpoint'} trend={totalPnl === null ? 'neutral' : totalPnl > 0 ? 'up' : totalPnl < 0 ? 'down' : 'neutral'} glow="green" />
        <MetricCard label="Net ROI" value={metrics && metrics.netROI !== null ? `${metrics.netROI >= 0 ? '+' : ''}${metrics.netROI.toFixed(2)}%` : '—'} change={metrics?.unrealizedComplete === false ? 'Unavailable until all positions have fresh marks' : metrics ? (metrics.winningTrades + metrics.losingTrades > 0 ? `Win rate ${metrics.winRate.toFixed(1)}% on closed positions` : 'No closed positions yet') : 'Awaiting performance endpoint'} trend={metrics && metrics.netROI !== null && metrics.netROI > 0 ? 'up' : metrics && metrics.netROI !== null && metrics.netROI < 0 ? 'down' : 'neutral'} glow="purple" />
        <MetricCard label="Fees + Slippage" value={metrics ? `${(metrics.feesPaid + metrics.slippageCost).toFixed(5)} SOL` : '—'} change={metrics ? `${metrics.totalTrades} positions recorded` : 'Awaiting performance endpoint'} trend="neutral" glow="gold" />
      </div>

      <GlassPanel variant="strong" glow="cyan" className="p-5">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="font-semibold text-hive-text">Recorded Equity History</h2>
          <span className="text-xs font-mono text-hive-textDim">{snapshots.length} snapshots</span>
        </div>
        {equityData.length > 1 ? <EquityCurveChart data={equityData} /> :
          <div className="py-16 text-center text-hive-textDim">Not enough persisted snapshots to draw an equity curve yet. The chart will appear after the backend records more than one snapshot.</div>}
      </GlassPanel>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <GlassPanel variant="strong" glow="purple" className="p-5">
          <h2 className="font-semibold text-hive-text mb-4">Current Position Allocation</h2>
          {allocationData.length ? <PositionAllocationChart data={allocationData} /> :
            <div className="py-16 text-center text-hive-textDim">{positions.length ? 'Waiting for fresh prices before valuing positions.' : 'No open positions are currently recorded.'}</div>}
          {unpricedPositionCount > 0 && <p className="mt-2 text-xs text-yellow">{unpricedPositionCount} position(s) excluded because no fresh market mark is available.</p>}
          {allocationData.length > 0 && <div className="mt-4 grid grid-cols-2 gap-2">
            {allocationData.map((item) => <div key={item.mint} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate text-hive-textDim">{item.symbol}</span>
              <span className="font-mono text-hive-text">{item.value.toFixed(4)} SOL</span>
            </div>)}
          </div>}
          <p className="mt-3 text-xs text-hive-textDim">Open-position cost basis: {totalInvested.toFixed(4)} SOL</p>
        </GlassPanel>

        <GlassPanel variant="strong" glow="green" className="p-5">
          <h2 className="font-semibold text-hive-text mb-4">Measured Trading Results</h2>
          {metrics ? <div className="grid grid-cols-2 gap-4">
            <div><p className="text-xs text-hive-textDim">Total positions</p><b className="text-xl font-mono">{metrics.totalTrades}</b></div>
            <div><p className="text-xs text-hive-textDim">Closed wins</p><b className="text-xl font-mono text-green">{metrics.winningTrades}</b></div>
            <div><p className="text-xs text-hive-textDim">Closed losses</p><b className="text-xl font-mono text-red">{metrics.losingTrades}</b></div>
            <div><p className="text-xs text-hive-textDim">Maximum drawdown</p><b className="text-xl font-mono">{metrics.maxDrawdown.toFixed(2)}%</b></div>
            <div><p className="text-xs text-hive-textDim">Average winning position</p><b className="text-xl font-mono">{metrics.winningTrades > 0 ? `${metrics.avgProfit.toFixed(5)} SOL` : '—'}</b></div>
            <div><p className="text-xs text-hive-textDim">Average losing position</p><b className="text-xl font-mono">{metrics.losingTrades > 0 ? `${metrics.avgLoss.toFixed(5)} SOL` : '—'}</b></div>
          </div> : <div className="py-12 text-center text-hive-textDim">Trading metrics have not been returned by the backend.</div>}
          <p className="mt-4 text-xs text-hive-textDim">No time-series win-rate or Sharpe history is fabricated. Only backend-calculated totals are shown.</p>
        </GlassPanel>
      </div>
    </div>
  );
}
