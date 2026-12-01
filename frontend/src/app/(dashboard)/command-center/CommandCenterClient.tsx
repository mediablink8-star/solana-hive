'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { api, type ScannerStatus } from '@/lib/api';
import { useDataStore } from '@/store';
import type { SpiderNode } from '@/types';
import { GlassPanel, MetricCard } from '@/components/UI';

const SpiderHive = dynamic(
  () => import('@/components/SpiderHive/SpiderHive').then((module) => module.SpiderHive),
  { ssr: false, loading: () => <div className="hive-network-loading"><div className="hive-loader-core" /><span>LOADING AGENT ROLE MAP…</span></div> }
);

function SectionHeading({ title, meta, accent = 'purple' }: { title: string; meta?: string; accent?: string }) {
  return <div className="hive-section-heading"><span className={`hive-heading-mark ${accent}`} /><h2>{title}</h2>{meta && <span className="hive-section-meta">{meta}</span>}</div>;
}

function Price({ value }: { value?: number }) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return <span className="hive-muted">—</span>;
  return <span className="hive-mono">${value < 0.01 ? value.toPrecision(5) : value.toLocaleString(undefined, { maximumFractionDigits: 5 })}</span>;
}

export default function CommandCenterClient() {
  const tokens = useDataStore((state) => state.tokens);
  const agents = useDataStore((state) => state.agents);
  const decisions = useDataStore((state) => state.decisions);
  const positions = useDataStore((state) => state.positions);
  const portfolioConfig = useDataStore((state) => state.portfolioConfig);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [scannerStatus, setScannerStatus] = useState<ScannerStatus | null>(null);
  const [scannerError, setScannerError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const status = await api.getScannerStatus();
        if (mounted) {
          setScannerStatus(status);
          setScannerError(null);
        }
      } catch (error) {
        if (mounted) setScannerError(error instanceof Error ? error.message : 'Scanner status unavailable');
      }
    };
    void load();
    const interval = setInterval(() => void load(), 15000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  const activeAgents = agents.filter((agent) => agent.status !== 'idle').length;
  const hasMarketData = tokens.length > 0;
  const markedPositions = positions.filter(position => position.mark_status !== 'unavailable' && position.unrealized_pnl !== null && position.unrealized_pnl !== undefined);
  const unpricedPositionCount = positions.length - markedPositions.length;
  const pnl = markedPositions.reduce((sum, position) => sum + (position.unrealized_pnl || 0), 0);
  const invested = positions.reduce((sum, position) => sum + (position.sol_invested || 0), 0);
  const balance = portfolioConfig?.balance;
  const portfolioValue = typeof balance === 'number' && unpricedPositionCount === 0 ? balance + invested + pnl : null;
  const latestDecisions = decisions.slice(0, 7);
  const marketTokens = tokens.slice(0, 8);
  const scannerMeta = scannerStatus?.lastSuccessAt
    ? `${scannerStatus.source || 'Market feed'} · ${scannerStatus.scanned} assets · ${new Date(scannerStatus.lastSuccessAt).toLocaleTimeString()}`
    : scannerStatus?.status.toUpperCase() || 'WAITING FOR SCANNER';

  return (
    <div className="hive-command-center">
      <section className="hive-command-hero">
        <div className="hive-hero-copy">
          <div className={`hive-kicker ${hasMarketData ? 'has-signal' : 'is-waiting'}`}><span className={`hive-live-dot ${hasMarketData ? '' : 'is-waiting'}`} /> {hasMarketData ? 'MARKET DATA RECEIVED' : 'AWAITING MARKET DATA'}</div>
          <h2>THE HIVE IS <em>{activeAgents > 0 ? 'ACTIVE.' : 'STANDING BY.'}</em></h2>
          <p>Market feed, recorded decisions, paper positions, and registered analysis roles.</p>
        </div>
        <div className="hive-hero-status">
          <div><span>EXECUTION MODE</span><b className="paper-label">PAPER ONLY</b></div>
          <div><span>DATA TRANSPORT</span><b>REST POLLING</b></div>
          <div><span>AGENT ACTIVITY</span><b>{activeAgents} / {agents.length} ACTIVE</b></div>
        </div>
      </section>

      <section className="hive-metric-grid">
        <MetricCard label="Portfolio Equity" value={portfolioValue === null ? '—' : `${portfolioValue.toFixed(4)} SOL`} change={unpricedPositionCount > 0 ? `${unpricedPositionCount} positions have no fresh mark` : portfolioValue === null ? 'Awaiting portfolio API' : `${pnl >= 0 ? '+' : ''}${pnl.toFixed(4)} SOL unrealized`} trend={unpricedPositionCount > 0 ? 'neutral' : pnl > 0 ? 'up' : pnl < 0 ? 'down' : 'neutral'} glow="purple" />
        <MetricCard label="Available Balance" value={balance === undefined ? '—' : `${balance.toFixed(4)} SOL`} change="Paper wallet" trend="neutral" glow="cyan" />
        <MetricCard label="Open Positions" value={portfolioConfig ? positions.length : '—'} change={portfolioConfig ? `${invested.toFixed(3)} SOL deployed` : 'Awaiting portfolio API'} trend="neutral" glow="green" />
        <MetricCard label="Market Universe" value={tokens.length} change="Assets returned by scanner" trend="neutral" glow="gold" />
      </section>

      <section className="hive-dashboard-grid">
        <div className="hive-network-panel">
          <GlassPanel variant="elevated" glow="purple" className="hive-panel-shell">
            <div className="hive-panel-topline"><SectionHeading title="HIVE ROLE MAP" meta="REGISTERED ANALYSIS ROLES" /><span className="hive-network-badge"><i /> {agents.length} ROLES</span></div>
            <div className="hive-network-stage">
              <SpiderHive onNodeClick={(node: SpiderNode) => setSelectedNode(node.name)} />
            </div>
            {selectedNode && <div className="hive-node-selection">SELECTED ROLE <b>{selectedNode}</b><button onClick={() => setSelectedNode(null)}>CLEAR</button></div>}
          </GlassPanel>
        </div>

        <aside className="hive-intelligence-column">
          <GlassPanel variant="strong" glow="purple" className="hive-panel-shell">
            <SectionHeading title="ROLE REGISTRY" meta={`${agents.length} REGISTERED`} />
            <div className="hive-agent-list">
              {agents.length ? agents.slice(0, 10).map((agent) => (
                <div className="hive-agent-row" key={agent.id}>
                  <span className={`hive-agent-avatar state-${agent.status}`}>{agent.name.slice(0, 1)}</span>
                  <div className="hive-agent-info"><b>{agent.name}</b><small>{agent.role}</small></div>
                  <span className={`hive-agent-status status-${agent.status}`}>{agent.status.toUpperCase()}</span>
                </div>
              )) : <div className="hive-empty-state">The backend agent registry has not returned any roles.</div>}
            </div>
            <p className="px-4 pb-3 text-xs text-hive-textDim">These are configured analysis roles, not a live connection to the external OpenBot runtime.</p>
          </GlassPanel>

          <GlassPanel variant="strong" glow="cyan" className="hive-panel-shell">
            <SectionHeading title="MARKET PULSE" meta={scannerMeta} accent="cyan" />
            <div className="hive-market-list">
              {marketTokens.length ? marketTokens.map((token) => (
                <div className="hive-market-row" key={token.mint}>
                  <div className="hive-token-avatar">{(token.symbol || '?').slice(0, 1)}</div>
                  <div className="hive-token-name"><b>{token.symbol || 'UNKNOWN'}</b><small>{token.mint.slice(0, 6)}…{token.mint.slice(-4)}</small></div>
                  <div className="hive-token-price"><Price value={token.price} />{typeof token.priceChange24h === 'number' && <small className={token.priceChange24h >= 0 ? 'positive' : 'negative'}>{token.priceChange24h >= 0 ? '+' : ''}{token.priceChange24h.toFixed(2)}%</small>}</div>
                </div>
              )) : <div className="hive-empty-state">
                {scannerError ? `Scanner status unavailable: ${scannerError}`
                  : scannerStatus?.status === 'error' ? `Latest scan failed: ${scannerStatus.lastError || 'Unknown provider error'}`
                  : scannerStatus?.status === 'scanning' ? 'Scanner is fetching market data from configured providers.'
                  : 'No market assets have been returned by the scanner yet.'}
              </div>}
            </div>
          </GlassPanel>
        </aside>
      </section>

      <section className="hive-bottom-grid">
        <GlassPanel variant="strong" glow="cyan" className="hive-panel-shell">
          <SectionHeading title="DECISION STREAM" meta="RECORDED BACKEND OUTPUT" accent="cyan" />
          <div className="hive-table-wrap">
            <table className="hive-data-table"><thead><tr><th>ROLE</th><th>ASSET</th><th>VERDICT</th><th>CONFIDENCE</th><th>TIME</th></tr></thead>
              <tbody>{latestDecisions.length ? latestDecisions.map((decision) => (
                <tr key={decision.id}><td>{decision.agent}</td><td className="hive-mono">{decision.mint.slice(0, 7)}…</td><td><span className={`hive-verdict verdict-${decision.recommendation.toLowerCase()}`}>{decision.recommendation}</span></td><td className="hive-mono">{Math.round(decision.confidence * 100)}%</td><td className="hive-muted">{new Date(decision.created_at).toLocaleTimeString()}</td></tr>
              )) : <tr><td colSpan={5} className="hive-empty-cell">No decisions have been recorded by the backend.</td></tr>}</tbody>
            </table>
          </div>
        </GlassPanel>

        <GlassPanel variant="strong" glow="green" className="hive-panel-shell">
          <SectionHeading title="OPEN PAPER POSITIONS" meta={portfolioConfig ? `${positions.length} POSITIONS` : 'PORTFOLIO UNAVAILABLE'} accent="green" />
          <div className="hive-position-list">
            {positions.length ? positions.slice(0, 7).map((position) => (
              <div className="hive-position-row" key={position.id}>
                <div><b>{position.symbol || position.mint.slice(0, 8) + '…'}</b><small>{position.qty.toFixed(4)} units · entry {position.entry_price.toPrecision(5)}</small></div>
                {position.mark_status === 'unavailable' || position.unrealized_pnl === null || position.unrealized_pnl === undefined
                  ? <div className="hive-position-pnl">P&L unavailable<small>Waiting for fresh price</small></div>
                  : <div className={`hive-position-pnl ${position.unrealized_pnl >= 0 ? 'positive' : 'negative'}`}>{position.unrealized_pnl >= 0 ? '+' : ''}{position.unrealized_pnl.toFixed(4)} SOL<small>{typeof position.unrealized_pnl_pct === 'number' ? `${position.unrealized_pnl_pct.toFixed(2)}%` : 'P&L pending'}</small></div>}
              </div>
            )) : <div className="hive-empty-state">{portfolioConfig ? 'No open paper positions have been recorded.' : 'Waiting for portfolio data from the backend.'}</div>}
          </div>
        </GlassPanel>
      </section>
      <div className="hive-safety-note"><span>◈</span> PAPER TRADING ONLY · LIVE EXECUTION IS NOT CONNECTED · MARKET VALUES COME FROM BACKEND PROVIDERS</div>
    </div>
  );
}
