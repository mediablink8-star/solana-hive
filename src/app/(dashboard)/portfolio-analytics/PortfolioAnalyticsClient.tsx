'use client';

import React, { useMemo } from 'react';
import { usePortfolio, useWebSocket } from '@/hooks/useApi';
import { clsx } from 'clsx';
import { 
  GlassPanel, 
  MetricCard, 
  GlowRing,
  GlassCard 
} from '@/components/UI';
import { 
  EquityCurveChart, 
  PositionAllocationChart, 
  PerformanceMetricsChart 
} from '@/components/Charts';

function generateMockEquityData() {
  const data = [];
  let equity = 1.0;
  let peak = 1.0;
  const now = Date.now();
  
  for (let i = 30; i >= 0; i--) {
    const timestamp = new Date(now - i * 24 * 60 * 60 * 1000).toISOString();
    const dailyReturn = (Math.random() - 0.48) * 0.05;
    equity = Math.max(0.1, equity * (1 + dailyReturn));
    peak = Math.max(peak, equity);
    const drawdown = (peak - equity) / peak;
    const pnl = equity - 1.0;
    
    data.push({ timestamp, equity, drawdown, pnl });
  }
  
  return data;
}

function generateMockPerformanceData() {
  const data = [];
  const now = Date.now();
  let winRate = 45;
  let profitFactor = 1.2;
  let sharpeRatio = 0.8;
  
  for (let i = 30; i >= 0; i--) {
    const timestamp = new Date(now - i * 24 * 60 * 60 * 1000).toISOString();
    
    winRate = Math.max(30, Math.min(70, winRate + (Math.random() - 0.5) * 5));
    profitFactor = Math.max(0.5, Math.min(3, profitFactor + (Math.random() - 0.5) * 0.3));
    sharpeRatio = Math.max(-1, Math.min(2.5, sharpeRatio + (Math.random() - 0.5) * 0.2));
    
    data.push({ timestamp, winRate, profitFactor, sharpeRatio });
  }
  
  return data;
}

export default function PortfolioAnalyticsClient() {
  const { portfolio, positions, portfolioConfig } = usePortfolio();
  const { wsConnected, connectionMode, lastHeartbeat } = useWebSocket();

  const totalValue = portfolioConfig 
    ? portfolioConfig.balance + positions.reduce((sum, p) => sum + (p.unrealized_pnl || 0), 0)
    : 0;

  const dailyPnl = positions.reduce((sum, p) => sum + (p.unrealized_pnl || 0), 0);
  const netRoi = portfolioConfig ? (dailyPnl / portfolioConfig.balance) * 100 : 0;

  const equityData = useMemo(() => generateMockEquityData(), []);
  const performanceData = useMemo(() => generateMockPerformanceData(), []);

  const allocationData = useMemo(() => {
    if (positions.length === 0) return [];
    
    const colors = ['#00e5ff', '#b87dff', '#00ff88', '#ff8800', '#ff3366', '#ffd700'];
    
    return positions.map((pos, i) => ({
      mint: pos.mint,
      symbol: pos.mint.slice(0, 6),
      value: pos.sol_invested + (pos.unrealized_pnl || 0),
      pnl: pos.unrealized_pnl || 0,
      pnlPct: pos.unrealized_pnl_pct || 0,
      color: colors[i % colors.length],
    }));
  }, [positions]);

  return (
    <div className="space-y-6 lg:space-y-8 animate-fade-in-up">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 stagger-children">
        <div>
          <h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl tracking-tight">Portfolio Analytics</h1>
          <p className="text-hive-textDim mt-1 text-lg">Performance metrics, P&L analysis, and portfolio insights</p>
        </div>
        <div className="flex items-center gap-4 flex-wrap">
          <GlassPanel variant="subtle" glow={connectionMode === 'websocket' ? 'green' : connectionMode === 'polling' ? 'yellow' : 'red'} className="px-4 py-2 flex items-center gap-2">
            <GlowRing size={12} color={connectionMode === 'websocket' ? 'green' : connectionMode === 'polling' ? 'yellow' : 'red'} intensity={connectionMode === 'polling' ? 2 : 1} />
            <span className={clsx('text-xs font-mono', connectionMode === 'websocket' ? 'text-green' : connectionMode === 'polling' ? 'text-yellow' : 'text-red')}>
              {connectionMode.toUpperCase()}
            </span>
          </GlassPanel>
          {lastHeartbeat && (
            <span className="text-hive-textDim text-xs font-mono hidden sm:block">
              Last update: {new Date(lastHeartbeat).toLocaleTimeString()}
            </span>
          )}
        </div>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 stagger-children">
        <MetricCard
          label="Total Value"
          value={`${totalValue.toFixed(4)} SOL`}
          change={dailyPnl !== 0 ? `${dailyPnl >= 0 ? '+' : ''}${dailyPnl.toFixed(4)} SOL` : 'No change'}
          trend={dailyPnl > 0 ? 'up' : dailyPnl < 0 ? 'down' : 'neutral'}
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          glow="cyan"
        />
        <MetricCard
          label="Net P&L"
          value={`${dailyPnl >= 0 ? '+' : ''}${dailyPnl.toFixed(4)} SOL`}
          change={netRoi !== 0 ? `${netRoi >= 0 ? '+' : ''}${netRoi.toFixed(2)}% ROI` : 'Break even'}
          trend={dailyPnl > 0 ? 'up' : dailyPnl < 0 ? 'down' : 'neutral'}
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M18 20V10M12 20V4M6 20v-6" strokeWidth="1.5" strokeLinecap="round" /></svg>}
          glow="green"
        />
        <MetricCard
          label="Net ROI"
          value={`${netRoi >= 0 ? '+' : ''}${netRoi.toFixed(2)}%`}
          change={portfolioConfig ? `From ${portfolioConfig.balance.toFixed(4)} SOL` : 'No initial capital'}
          trend={netRoi > 0 ? 'up' : netRoi < 0 ? 'down' : 'neutral'}
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M3 3v18h18M3 3l18 18" strokeWidth="1.5" /></svg>}
          glow="gold"
        />
        <MetricCard
          label="Cash Balance"
          value={`${portfolioConfig?.balance.toFixed(4) || '0'} SOL`}
          change={`Max ${(portfolioConfig?.max_alloc || 0.1) * 100}% per position`}
          trend="neutral"
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" strokeWidth="1.5" /><path d="M3 5v14a2 2 0 0 0 2 2h16v-4" strokeWidth="1.5" /><path d="M3 11h18" strokeWidth="1.5" /></svg>}
          glow="purple"
        />
      </div>

      {/* Equity Curve Chart */}
      <EquityCurveChart data={equityData} />

      {/* Position Allocation & Performance Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <PositionAllocationChart data={allocationData} />
        <PerformanceMetricsChart data={performanceData} />
      </div>

      {/* Detailed Metrics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 stagger-children">
        <GlassCard variant="elevated" hoverGlow="cyan" className="p-5">
          <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">Starting Capital</p>
          <p className="font-mono font-semibold text-xl">{portfolioConfig?.balance.toFixed(4) || '1.0000'} SOL</p>
        </GlassCard>
        <GlassCard variant="elevated" hoverGlow="green" className="p-5">
          <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">Current Value</p>
          <p className="font-mono font-semibold text-xl text-gradient-cyan">{totalValue.toFixed(4)} SOL</p>
        </GlassCard>
        <GlassCard variant="elevated" hoverGlow="gold" className="p-5">
          <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">Net P&L</p>
          <p className={clsx('font-mono font-semibold text-xl', dailyPnl >= 0 ? 'text-green' : 'text-red')}>
            {dailyPnl >= 0 ? '+' : ''}{dailyPnl.toFixed(4)} SOL
          </p>
        </GlassCard>
        <GlassCard variant="elevated" hoverGlow="purple" className="p-5">
          <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">ROI</p>
          <p className={clsx('font-mono font-semibold text-xl', netRoi >= 0 ? 'text-green' : 'text-red')}>
            {netRoi >= 0 ? '+' : ''}{netRoi.toFixed(2)}%
          </p>
        </GlassCard>
      </div>
    </div>
  );
}