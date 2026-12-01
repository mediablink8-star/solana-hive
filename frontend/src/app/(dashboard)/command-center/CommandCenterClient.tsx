'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { useDataStore } from '@/store';
import type { SpiderNode } from '@/types';
import { GlassPanel, MetricCard } from '@/components/UI';

const SpiderHive = dynamic(
  () => import('@/components/SpiderHive/SpiderHive').then((module) => module.SpiderHive),
  { ssr: false, loading: () => <div className="hive-network-loading"><div className="hive-loader-core" /><span>BOOTING HIVE NETWORK…</span></div> }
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

  const activeAgents = agents.filter((agent) => agent.status !== 'idle').length;
  const hasSignal = tokens.length > 0 || agents.length > 0 || decisions.length > 0;
  const pnl = positions.reduce((sum, position) => sum + (position.unrealized_pnl || 0), 0);
  const invested = positions.reduce((sum, position) => sum + (position.sol_invested || 0), 0);
  const balance = portfolioConfig?.balance ?? 0;
  const portfolioValue = balance + invested + pnl;
  const latestDecisions = decisions.slice(0, 7);
  const marketTokens = tokens.slice(0, 8);

  return (
    <div className="hive-command-center">
      <section className="hive-command-hero">
        <div className="hive-hero-copy">
          <div className={`hive-kicker ${hasSignal ? "has-signal" : "is-waiting"}`}><span className={`hive-live-dot ${hasSignal ? "" : "is-waiting"}`} /> {hasSignal ? "HIVE SIGNAL RECEIVED" : "AWAITING FIRST SIGNAL"}</div>
          <h2>THE HIVE IS <em>{activeAgents > 0 ? "ACTIVE." : "STANDING BY."}</em></h2>
          <p>One command surface. Independent agents. Shared intelligence. Every decision is visible.</p>
        </div>
        <div className="hive-hero-status">
          <div><span>EXECUTION MODE</span><b className="paper-label">PAPER ONLY</b></div>
          <div><span>DATA TRANSPORT</span><b>REST POLLING</b></div>
          <div><span>AGENT ACTIVITY</span><b>{activeAgents} / {agents.length} ACTIVE</b></div>
        </div>
      </section>

      <section className="hive-metric-grid">
        <MetricCard label="Portfolio Equity" value={`${portfolioValue.toFixed(4)} SOL`} change={`${pnl >= 0 ? '+' : ''}${pnl.toFixed(4)} SOL unrealized`} trend={pnl > 0 ? 'up' : pnl < 0 ? 'down' : 'neutral'} glow="purple" />
        <MetricCard label="Available Balance" value={`${balance.toFixed(4)} SOL`} change="Paper wallet" trend="neutral" glow="cyan" />
        <MetricCard label="Open Positions" value={positions.length} change={`${invested.toFixed(3)} SOL deployed`} trend="neutral" glow="green" />
        <MetricCard label="Market Universe" value={tokens.length} change="Assets in scanner feed" trend="neutral" glow="gold" />
      </section>

      <section className="hive-dashboard-grid">
        <div className="hive-network-panel">
          <GlassPanel variant="elevated" glow="purple" className="hive-panel-shell">
            <div className="hive-panel-topline"><SectionHeading title="HIVE NETWORK" meta="LIVE AGENT TOPOLOGY" /><span className="hive-network-badge"><i /> {agents.length} NODES</span></div>
            <div className="hive-network-stage">
              <SpiderHive onNodeClick={(node: SpiderNode) => setSelectedNode(node.name)} />
            </div>
            {selectedNode && <div className="hive-node-selection">SELECTED NODE <b>{selectedNode}</b><button onClick={() => setSelectedNode(null)}>CLEAR</button></div>}
          </GlassPanel>
        </div>

        <aside className="hive-intelligence-column">
          <GlassPanel variant="strong" glow="purple" className="hive-panel-shell">
            <SectionHeading title="AGENT ROSTER" meta={`${agents.length} REGISTERED`} />
            <div className="hive-agent-list">
              {agents.length ? agents.slice(0, 10).map((agent) => (
                <div className="hive-agent-row" key={agent.id}>
                  <span className={`hive-agent-avatar state-${agent.status}`}>{agent.name.slice(0, 1)}</span>
                  <div className="hive-agent-info"><b>{agent.name}</b><small>{agent.currentTask || agent.role}</small></div>
                  <span className={`hive-agent-status status-${agent.status}`}>{agent.status.toUpperCase()}</span>
                </div>
              )) : <div className="hive-empty-state">Waiting for the agent registry to respond.</div>}
            </div>
          </GlassPanel>

          <GlassPanel variant="strong" glow="cyan" className="hive-panel-shell">
            <SectionHeading title="MARKET PULSE" meta="SCANNER DATA" accent="cyan" />
            <div className="hive-market-list">
              {marketTokens.length ? marketTokens.map((token) => (
                <div className="hive-market-row" key={token.mint}>
                  <div className="hive-token-avatar">{(token.symbol || '?').slice(0, 1)}</div>
                  <div className="hive-token-name"><b>{token.symbol || 'UNKNOWN'}</b><small>{token.mint.slice(0, 6)}…{token.mint.slice(-4)}</small></div>
                  <div className="hive-token-price"><Price value={token.price} />{typeof token.priceChange24h === 'number' && <small className={token.priceChange24h >= 0 ? 'positive' : 'negative'}>{token.priceChange24h >= 0 ? '+' : ''}{token.priceChange24h.toFixed(2)}%</small>}</div>
                </div>
              )) : <div className="hive-empty-state">No market assets received yet. Scanner data will appear here when the API responds.</div>}
            </div>
          </GlassPanel>
        </aside>
      </section>

      <section className="hive-bottom-grid">
        <GlassPanel variant="strong" glow="cyan" className="hive-panel-shell">
          <SectionHeading title="DECISION STREAM" meta="RECENT AGENT OUTPUT" accent="cyan" />
          <div className="hive-table-wrap">
            <table className="hive-data-table"><thead><tr><th>AGENT</th><th>ASSET</th><th>VERDICT</th><th>CONFIDENCE</th><th>TIME</th></tr></thead>
              <tbody>{latestDecisions.length ? latestDecisions.map((decision) => (
                <tr key={decision.id}><td>{decision.agent}</td><td className="hive-mono">{decision.mint.slice(0, 7)}…</td><td><span className={`hive-verdict verdict-${decision.recommendation.toLowerCase()}`}>{decision.recommendation}</span></td><td className="hive-mono">{Math.round(decision.confidence * 100)}%</td><td className="hive-muted">{new Date(decision.created_at).toLocaleTimeString()}</td></tr>
              )) : <tr><td colSpan={5} className="hive-empty-cell">No agent decisions recorded yet.</td></tr>}</tbody>
            </table>
          </div>
        </GlassPanel>

        <GlassPanel variant="strong" glow="green" className="hive-panel-shell">
          <SectionHeading title="OPEN POSITIONS" meta={`${positions.length} PAPER POSITIONS`} accent="green" />
          <div className="hive-position-list">
            {positions.length ? positions.slice(0, 7).map((position) => (
              <div className="hive-position-row" key={position.id}>
                <div><b>{position.symbol || position.mint.slice(0, 8) + '…'}</b><small>{position.qty.toFixed(4)} units · entry {position.entry_price.toPrecision(5)}</small></div>
                <div className={`hive-position-pnl ${(position.unrealized_pnl || 0) >= 0 ? 'positive' : 'negative'}`}>{(position.unrealized_pnl || 0) >= 0 ? '+' : ''}{(position.unrealized_pnl || 0).toFixed(4)} SOL<small>{position.unrealized_pnl_pct !== undefined ? `${position.unrealized_pnl_pct.toFixed(2)}%` : 'P&L pending'}</small></div>
              </div>
            )) : <div className="hive-empty-state">No open positions. Paper trades will appear here after execution.</div>}
          </div>
        </GlassPanel>
      </section>
      <div className="hive-safety-note"><span>◈</span> PAPER TRADING ENVIRONMENT · LIVE EXECUTION IS DISABLED · MARKET VALUES REFLECT THE BACKEND FEED</div>
    </div>
  );
}
