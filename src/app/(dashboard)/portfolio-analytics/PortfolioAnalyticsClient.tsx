'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { usePortfolio, useWebSocket } from '@/hooks/useApi';
import { api } from '@/lib/api';
import type { PerformanceMetrics, Snapshot } from '@/types';
import { clsx } from 'clsx';
import { GlassPanel, MetricCard, GlowRing, GlassCard } from '@/components/UI';
import { EquityCurveChart, PositionAllocationChart } from '@/components/Charts';

export default function PortfolioAnalyticsClient() {
  const { positions, portfolioConfig } = usePortfolio();
  const { connectionMode, lastHeartbeat } = useWebSocket();
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [metrics, setMetrics] = useState<PerformanceMetrics | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [snapshotData, metricData] = await Promise.all([api.getSnapshots(), api.getPerformanceMetrics()]);
      setSnapshots(snapshotData); setMetrics(metricData); setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Unable to load portfolio analytics');
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, [refresh]);

  const marketValue = positions.reduce((sum,p) => sum + (p.qty * (p.current_price || p.entry_price)), 0);
  const totalValue = (portfolioConfig?.balance || 0) + marketValue;
  const unrealizedPnl = metrics?.totalUnrealizedPnl ?? positions.reduce((sum,p)=>sum+(p.unrealized_pnl||0),0);
  const realizedPnl = metrics?.totalRealizedPnl ?? 0;
  const totalPnl = realizedPnl + unrealizedPnl;
  const netRoi = metrics?.netROI ?? 0;

  const equityData = useMemo(() => snapshots.map(snapshot => ({
    timestamp:snapshot.ts,
    equity:snapshot.equity ?? snapshot.balance,
    drawdown:snapshot.drawdown ?? 0,
    pnl:snapshot.pnl ?? 0
  })), [snapshots]);

  const allocationData = useMemo(() => {
    const colors = ['#00e5ff', '#b87dff', '#00ff88', '#ff8800', '#ff3366', '#ffd700'];
    return positions.map((pos,i) => ({
      mint:pos.mint,
      symbol:pos.symbol || pos.mint.slice(0,6),
      value:pos.qty * (pos.current_price || pos.entry_price),
      pnl:pos.unrealized_pnl || 0,
      pnlPct:pos.unrealized_pnl_pct || 0,
      color:colors[i%colors.length]
    })).filter(item=>item.value>0);
  }, [positions]);

  const format = (value:number) => value.toFixed(4);

  return (
    <div className="space-y-6 lg:space-y-8 animate-fade-in-up">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div><h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl tracking-tight">Portfolio Analytics</h1><p className="text-hive-textDim mt-1 text-lg">Actual paper ledger, marked-to-market equity and performance</p></div>
        <div className="flex items-center gap-4 flex-wrap">
          <GlassPanel variant="subtle" glow="yellow" className="px-4 py-2 flex items-center gap-2"><GlowRing size={12} color="yellow" intensity={2}/><span className="text-xs font-mono text-yellow">{connectionMode.toUpperCase()}</span></GlassPanel>
          {lastHeartbeat && <span className="text-hive-textDim text-xs font-mono hidden sm:block">Last update: {new Date(lastHeartbeat).toLocaleTimeString()}</span>}
          <button onClick={refresh} className="glass px-4 py-2 rounded-xl border border-hive-border/50 text-sm">Refresh</button>
        </div>
      </div>

      {loadError && <div className="rounded-xl border border-red/30 bg-red/10 p-4 text-sm text-red">{loadError}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Total Equity" value={`${format(totalValue)} SOL`} change="Cash + open market value" trend="neutral" glow="cyan" icon={<span>◎</span>}/>
        <MetricCard label="Total P&L" value={`${totalPnl>=0?'+':''}${format(totalPnl)} SOL`} change={`${realizedPnl>=0?'+':''}${format(realizedPnl)} realized`} trend={totalPnl>0?'up':totalPnl<0?'down':'neutral'} glow="green" icon={<span>↗</span>}/>
        <MetricCard label="Net ROI" value={`${netRoi>=0?'+':''}${netRoi.toFixed(2)}%`} change="Since paper portfolio start" trend={netRoi>0?'up':netRoi<0?'down':'neutral'} glow="gold" icon={<span>%</span>}/>
        <MetricCard label="Cash Balance" value={`${format(portfolioConfig?.balance || 0)} SOL`} change={`Max ${((portfolioConfig?.max_alloc || 0.1)*100).toFixed(0)}% initial capital per trade`} trend="neutral" glow="purple" icon={<span>◈</span>}/>
      </div>

      {equityData.length >= 2 ? <EquityCurveChart data={equityData}/> :
        <GlassPanel variant="strong" glow="cyan" className="p-8 text-center"><h3 className="text-hive-text font-semibold">Equity history is being collected</h3><p className="text-hive-textDim text-sm mt-2">Real equity snapshots appear after portfolio activity. No synthetic performance data is shown.</p></GlassPanel>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {allocationData.length ? <PositionAllocationChart data={allocationData}/> :
          <GlassPanel variant="strong" glow="purple" className="p-8 text-center"><h3 className="text-hive-text font-semibold">No open allocations</h3><p className="text-hive-textDim text-sm mt-2">Open paper positions to see the allocation breakdown.</p></GlassPanel>}
        <GlassPanel variant="strong" glow="green" className="p-5">
          <h3 className="font-semibold text-hive-text mb-4">Measured performance</h3>
          <div className="grid grid-cols-2 gap-4">
            <GlassCard variant="subtle" className="p-4"><p className="text-xs text-hive-textDim">Win rate</p><p className="text-2xl font-mono text-green mt-1">{(metrics?.winRate ?? 0).toFixed(1)}%</p></GlassCard>
            <GlassCard variant="subtle" className="p-4"><p className="text-xs text-hive-textDim">Profit factor</p><p className="text-2xl font-mono text-hive-text mt-1">{metrics?.profitFactor == null ? 'N/A' : metrics.profitFactor.toFixed(2)}</p></GlassCard>
            <GlassCard variant="subtle" className="p-4"><p className="text-xs text-hive-textDim">Max drawdown</p><p className="text-2xl font-mono text-red mt-1">{(metrics?.maxDrawdown ?? 0).toFixed(2)}%</p></GlassCard>
            <GlassCard variant="subtle" className="p-4"><p className="text-xs text-hive-textDim">Trades</p><p className="text-2xl font-mono text-hive-text mt-1">{metrics?.totalTrades ?? 0}</p></GlassCard>
            <GlassCard variant="subtle" className="p-4"><p className="text-xs text-hive-textDim">Fees paid</p><p className="text-xl font-mono text-hive-text mt-1">{format(metrics?.feesPaid ?? 0)} SOL</p></GlassCard>
            <GlassCard variant="subtle" className="p-4"><p className="text-xs text-hive-textDim">Estimated slippage</p><p className="text-xl font-mono text-hive-text mt-1">{format(metrics?.slippageCost ?? 0)} SOL</p></GlassCard>
          </div>
          <p className="text-xs text-hive-textDim mt-4">Statistics are calculated from the recorded paper ledger and available price snapshots. Sharpe ratio and unsupported historical metrics are intentionally not fabricated.</p>
        </GlassPanel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <GlassCard variant="elevated" hoverGlow="cyan" className="p-5"><p className="text-hive-textDim text-xs font-mono uppercase mb-1">Starting Capital</p><p className="font-mono font-semibold text-xl">{format(portfolioConfig?.initial_balance ?? 1)} SOL</p></GlassCard>
        <GlassCard variant="elevated" hoverGlow="green" className="p-5"><p className="text-hive-textDim text-xs font-mono uppercase mb-1">Current Equity</p><p className="font-mono font-semibold text-xl text-gradient-cyan">{format(totalValue)} SOL</p></GlassCard>
        <GlassCard variant="elevated" hoverGlow="gold" className="p-5"><p className="text-hive-textDim text-xs font-mono uppercase mb-1">Realized P&amp;L</p><p className={clsx('font-mono font-semibold text-xl',realizedPnl>=0?'text-green':'text-red')}>{realizedPnl>=0?'+':''}{format(realizedPnl)} SOL</p></GlassCard>
        <GlassCard variant="elevated" hoverGlow="purple" className="p-5"><p className="text-hive-textDim text-xs font-mono uppercase mb-1">Unrealized P&amp;L</p><p className={clsx('font-mono font-semibold text-xl',unrealizedPnl>=0?'text-green':'text-red')}>{unrealizedPnl>=0?'+':''}{format(unrealizedPnl)} SOL</p></GlassCard>
      </div>
    </div>
  );
}
