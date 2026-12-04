'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, BarChart3, Clock3, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';
import { api } from '@/lib/api';
import type { PerformanceMetrics, Snapshot } from '@/types';
import { usePortfolio } from '@/hooks/useApi';
import './portfolio-analytics.css';

type Period = '24H' | '7D' | '30D' | '90D' | 'ALL';
const PERIODS: Period[] = ['24H', '7D', '30D', '90D', 'ALL'];
const money = (value: number | null | undefined, digits = 4) =>
  typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : '—';
const signed = (value: number | null | undefined, digits = 4) =>
  typeof value === 'number' && Number.isFinite(value) ? `${value >= 0 ? '+' : ''}${money(value, digits)}` : '—';

function Stat({ label, value, note, tone = 'neutral', icon: Icon }: {
  label: string; value: string; note?: string; tone?: 'neutral' | 'positive' | 'negative' | 'purple'; icon: React.ElementType;
}) {
  return <article className={`pa-stat pa-${tone}`}>
    <div className="pa-stat-top"><span>{label}</span><Icon size={16} /></div>
    <strong>{value}</strong>
    {note && <small>{note}</small>}
  </article>;
}

function EquityChart({ data }: { data: Array<{ ts: string; value: number }> }) {
  if (data.length < 2) return <div className="pa-chart-empty"><Activity size={20}/><b>Building your equity history</b><span>At least two valid, persisted portfolio snapshots are required to draw this chart.</span></div>;
  const values = data.map(d => d.value);
  const min = Math.min(...values), max = Math.max(...values), spread = max - min || Math.max(Math.abs(max) * .01, .000001);
  const points = values.map((v, i) => ({ x: 8 + i / (values.length - 1) * 984, y: 190 - ((v - min) / spread) * 158 }));
  const line = points.map((p, i) => `${i ? 'L' : 'M'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const area = `${line} L 992 198 L 8 198 Z`;
  return <div className="pa-chart-wrap">
    <svg viewBox="0 0 1000 220" preserveAspectRatio="none" role="img" aria-label="Recorded portfolio equity curve">
      <defs><linearGradient id="pa-equity-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#a78bfa" stopOpacity=".28"/><stop offset="100%" stopColor="#a78bfa" stopOpacity="0"/></linearGradient></defs>
      {[42, 92, 142, 192].map(y => <line key={y} x1="8" x2="992" y1={y} y2={y} stroke="rgba(196,181,253,.12)" strokeDasharray="4 7"/>)}
      <path d={area} fill="url(#pa-equity-fill)"/><path d={line} fill="none" stroke="#b69aff" strokeWidth="2.8" vectorEffect="non-scaling-stroke"/>
      <circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r="5" fill="#e9ddff" stroke="#a78bfa" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
    </svg>
    <div className="pa-chart-axis"><span>{new Date(data[0].ts).toLocaleString()}</span><span>{data.length} VERIFIED SNAPSHOTS</span><span>{new Date(data[data.length - 1].ts).toLocaleString()}</span></div>
  </div>;
}

export default function PortfolioAnalyticsClient() {
  const { positions, portfolioConfig, refetch } = usePortfolio();
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [metrics, setMetrics] = useState<PerformanceMetrics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>('ALL');
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [snapshotRows, performance] = await Promise.all([api.getSnapshots(), api.getPerformanceMetrics()]);
      setSnapshots(snapshotRows);
      setMetrics(performance);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load portfolio analytics');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), 15000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  const cutoff = useMemo(() => {
    if (period === 'ALL') return 0;
    const duration: Record<Exclude<Period, 'ALL'>, number> = { '24H': 86400000, '7D': 604800000, '30D': 2592000000, '90D': 7776000000 };
    return Date.now() - duration[period];
  }, [period]);

  const chartData = useMemo(() => snapshots
    .filter(s => (s.unpricedPositions ?? 0) === 0 && typeof s.equity === 'number' && Number.isFinite(s.equity))
    .filter(s => !cutoff || new Date(s.ts).getTime() >= cutoff)
    .sort((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime())
    .map(s => ({ ts: s.ts, value: s.equity as number })), [snapshots, cutoff]);

  const openPositions = positions.filter(p => p.status === 'open');
  const pricedPositions = openPositions.filter(p => p.mark_status === 'available' && typeof p.market_value === 'number' && p.unrealized_pnl != null);
  const unpriced = openPositions.length - pricedPositions.length;
  const marketValue = pricedPositions.reduce((sum, p) => sum + (p.market_value || 0), 0);
  const invested = openPositions.reduce((sum, p) => sum + (p.sol_invested || 0), 0);
  const cash = portfolioConfig?.balance;
  const equity = typeof cash === 'number' && unpriced === 0 ? cash + marketValue : null;
  const unrealized = unpriced === 0 ? pricedPositions.reduce((sum, p) => sum + (p.unrealized_pnl || 0), 0) : null;
  const totalPnl = metrics && metrics.unrealizedComplete !== false && metrics.totalUnrealizedPnl != null
    ? metrics.totalRealizedPnl + metrics.totalUnrealizedPnl : null;
  const curveDrawdown = useMemo(() => {
    let peak = Number.NEGATIVE_INFINITY, max = 0;
    chartData.forEach(point => { peak = Math.max(peak, point.value); if (peak > 0) max = Math.max(max, (peak - point.value) / peak * 100); });
    return chartData.length > 1 ? max : null;
  }, [chartData]);

  return <main className="portfolio-analytics-page">
    <header className="pa-heading">
      <div><div className="pa-eyebrow"><span/> CAPITAL INTELLIGENCE / PAPER ACCOUNT</div><h1>Portfolio <em>Analytics</em></h1><p>Performance, exposure and risk measured from your recorded trading ledger.</p></div>
      <div className="pa-actions"><span className="pa-live-label"><i/> BACKEND DATA · 15S SYNC</span><button type="button" onClick={() => { void refresh(); void refetch(); }} disabled={loading}><RefreshCw size={14} className={loading ? 'pa-spin' : ''}/> Refresh</button></div>
    </header>

    {error && <div className="pa-error" role="alert"><ShieldCheck size={16}/><span>Analytics refresh failed: {error}. Previously loaded values are retained.</span></div>}

    <section className="pa-stat-grid" aria-label="Portfolio summary">
      <Stat label="TOTAL EQUITY" value={equity == null ? '—' : `${money(equity)} SOL`} note={equity == null ? 'Incomplete position marks' : 'Cash + currently marked positions'} tone="purple" icon={Wallet}/>
      <Stat label="REALIZED + UNREALIZED" value={totalPnl == null ? 'Incomplete' : `${signed(totalPnl)} SOL`} note={metrics?.unrealizedComplete === false ? 'At least one position is not currently marked' : 'Backend performance calculation'} tone={totalPnl == null ? 'neutral' : totalPnl >= 0 ? 'positive' : 'negative'} icon={Activity}/>
      <Stat label="NET ROI" value={metrics?.netROI == null ? '—' : `${signed(metrics.netROI, 2)}%`} note={metrics ? `${metrics.winningTrades + metrics.losingTrades} closed outcomes` : 'Waiting for performance endpoint'} tone={metrics?.netROI == null ? 'neutral' : metrics.netROI >= 0 ? 'positive' : 'negative'} icon={BarChart3}/>
      <Stat label="AVAILABLE CASH" value={cash == null ? '—' : `${money(cash)} SOL`} note={portfolioConfig ? `${openPositions.length} open positions · ${unpriced} unpriced` : 'Portfolio unavailable'} icon={Wallet}/>
    </section>

    <section className="pa-panel pa-equity-panel">
      <div className="pa-panel-heading"><div><span className="pa-section-kicker">PERFORMANCE HISTORY</span><h2>Equity curve</h2><p>Persisted snapshots only. No synthetic backfill.</p></div><div className="pa-periods" role="group" aria-label="Equity history period">{PERIODS.map(p => <button key={p} type="button" className={period === p ? 'selected' : ''} onClick={() => setPeriod(p)}>{p}</button>)}</div></div>
      <div className="pa-chart-summary"><strong>{chartData.length ? `${money(chartData[chartData.length - 1].value)} SOL` : '—'}</strong><span>Latest valid recorded equity</span><span className="pa-chart-dd">Observed drawdown: {curveDrawdown == null ? '—' : `${curveDrawdown.toFixed(2)}%`}</span></div>
      <EquityChart data={chartData}/>
      {chartData.length < 2 && <div className="pa-data-note">A valid equity history will appear as the backend persists more complete snapshots. This is not a live mark-to-market history.</div>}
    </section>

    <section className="pa-lower-grid">
      <div className="pa-panel">
        <div className="pa-panel-heading"><div><span className="pa-section-kicker">CAPITAL DEPLOYMENT</span><h2>Open position exposure</h2><p>Current market value from available marks.</p></div><span className="pa-count">{openPositions.length} OPEN</span></div>
        <div className="pa-exposure-top"><div><small>MARKED VALUE</small><strong>{unpriced ? 'Incomplete' : `${money(marketValue)} SOL`}</strong></div><div><small>OPEN COST BASIS</small><strong>{money(invested)} SOL</strong></div><div><small>UNREALIZED P&L</small><strong className={unrealized == null ? '' : unrealized >= 0 ? 'pa-positive' : 'pa-negative'}>{unrealized == null ? '—' : `${signed(unrealized)} SOL`}</strong></div></div>
        {openPositions.length ? <div className="pa-position-list">{openPositions.map(p => <div className="pa-position" key={p.id}><div className="pa-token-mark">{(p.symbol || p.mint).slice(0, 2).toUpperCase()}</div><div className="pa-token-name"><b>{p.symbol || `${p.mint.slice(0, 6)}…`}</b><small>{p.mint.slice(0, 5)}…{p.mint.slice(-5)}</small></div><div className="pa-position-values"><b>{p.market_value == null ? '—' : `${money(p.market_value)} SOL`}</b><small>{p.unrealized_pnl == null ? 'Mark unavailable' : `${signed(p.unrealized_pnl)} SOL`}</small></div><span className={p.mark_status === 'available' ? 'pa-mark-ok' : 'pa-mark-stale'}>{p.mark_status === 'available' ? 'MARKED' : 'UNPRICED'}</span></div>)}</div> : <div className="pa-chart-empty"><Wallet size={20}/><b>No open positions</b><span>New paper positions will appear here when recorded by the backend.</span></div>}
        {unpriced > 0 && <div className="pa-data-note">{unpriced} open position(s) have no available mark. Total equity is withheld rather than understated.</div>}
      </div>

      <div className="pa-panel">
        <div className="pa-panel-heading"><div><span className="pa-section-kicker">TRADE QUALITY</span><h2>Measured statistics</h2><p>Calculated from backend-recorded outcomes.</p></div><span className="pa-count">ALL TIME</span></div>
        <div className="pa-metric-list">
          <div><span>Closed trades</span><b>{metrics?.totalTrades ?? '—'}</b></div>
          <div><span>Winning trades</span><b className="pa-positive">{metrics?.winningTrades ?? '—'}</b></div>
          <div><span>Losing trades</span><b className="pa-negative">{metrics?.losingTrades ?? '—'}</b></div>
          <div><span>Win rate</span><b>{metrics ? `${metrics.winRate.toFixed(2)}%` : '—'}</b></div>
          <div><span>Average winning trade</span><b>{metrics && metrics.winningTrades ? `${money(metrics.avgProfit, 5)} SOL` : '—'}</b></div>
          <div><span>Average losing trade</span><b>{metrics && metrics.losingTrades ? `${money(metrics.avgLoss, 5)} SOL` : '—'}</b></div>
          <div><span>Profit factor</span><b>{metrics && Number.isFinite(metrics.profitFactor) ? metrics.profitFactor.toFixed(3) : '—'}</b></div>
          <div><span>Maximum drawdown</span><b>{metrics ? `${metrics.maxDrawdown.toFixed(2)}%` : '—'}</b></div>
          <div><span>Fees paid</span><b>{metrics ? `${money(metrics.feesPaid, 5)} SOL` : '—'}</b></div>
          <div><span>Estimated slippage cost</span><b>{metrics ? `${money(metrics.slippageCost, 5)} SOL` : '—'}</b></div>
        </div>
        <div className="pa-stat-footnote"><ShieldCheck size={14}/> Win rate and profit factor are based on closed trades returned by the backend. No agent-level attribution or holding-time metric is inferred where the API does not provide it.</div>
      </div>
    </section>

    <footer className="pa-footer"><span><ArrowUpRight size={13}/> REAL BACKEND RECORDS</span><span><ArrowDownRight size={13}/> UNPRICED ASSETS EXCLUDED FROM MARKED EQUITY</span><span><Clock3 size={13}/> SNAPSHOT HISTORY: {snapshots.length}</span></footer>
  </main>;
}
