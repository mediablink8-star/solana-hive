'use client';

import React, { useEffect, useState } from 'react';
import { api, type ScannerStatus } from '@/lib/api';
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
<<<<<<< HEAD
  const { tokens, error: tokensError } = useTokens();
  const { agents, error: agentsError, startAllAgents, stopAllAgents } = useAgents();
  const { decisions } = useDecisions();
  const { portfolio, positions, portfolioConfig } = usePortfolio();
  const { fetchStatus, fetchReport } = useValidation();
  const { wsConnected, connectionMode, lastHeartbeat } = useWebSocket();
  const { health, error: healthError } = useHealth();
=======
  const tokens = useDataStore((state) => state.tokens);
  const agents = useDataStore((state) => state.agents);
  const decisions = useDataStore((state) => state.decisions);
  const positions = useDataStore((state) => state.positions);
  const portfolioConfig = useDataStore((state) => state.portfolioConfig);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
>>>>>>> e3dd3fdfad26fc8784936550d09af37b2cd6785a

  const activeAgents = agents.filter((agent) => agent.status !== 'idle').length;
  const hasSignal = tokens.length > 0 || decisions.length > 0;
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
            <div className="hive-panel-topline"><SectionHeading title="HIVE NETWORK" meta="REGISTERED AGENT ROLES" /><span className="hive-network-badge"><i /> {agents.length} NODES</span></div>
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
            <SectionHeading
              title="MARKET PULSE"
              meta={scannerStatus?.lastSuccessAt
                ? `${scannerStatus.source || 'Market feed'} · ${scannerStatus.scanned} assets · ${new Date(scannerStatus.lastSuccessAt).toLocaleTimeString()}`
                : scannerStatus?.status.toUpperCase() || 'WAITING FOR SCANNER'}
              accent="cyan"
            />
            <div className="hive-market-list">
              {marketTokens.length ? marketTokens.map((token) => (
                <div className="hive-market-row" key={token.mint}>
                  <div className="hive-token-avatar">{(token.symbol || '?').slice(0, 1)}</div>
                  <div className="hive-token-name"><b>{token.symbol || 'UNKNOWN'}</b><small>{token.mint.slice(0, 6)}…{token.mint.slice(-4)}</small></div>
                  <div className="hive-token-price"><Price value={token.price} />{typeof token.priceChange24h === 'number' && <small className={token.priceChange24h >= 0 ? 'positive' : 'negative'}>{token.priceChange24h >= 0 ? '+' : ''}{token.priceChange24h.toFixed(2)}%</small>}</div>
                </div>
              )) : <div className="hive-empty-state">
                  {scannerStatusError ? `Scanner status unavailable: ${scannerStatusError}`
                    : scannerStatus?.status === 'error' ? `Latest scan failed: ${scannerStatus.lastError || 'Unknown provider error'}`
                    : scannerStatus?.status === 'scanning' ? 'Scanner is currently fetching market data from configured providers.'
                    : 'No market assets have been returned by the scanner yet.'}
                </div>}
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
<<<<<<< HEAD
            </div>
            <div className="h-[70vh] lg:h-[80vh] p-4">
              <SpiderHive 
                onNodeClick={(node) => {
                  console.log('Node clicked:', node);
                }} 
              />
            </div>
          </GlassPanel>
        </main>

        {/* Right Panel - Intelligence Feed */}
        <aside className="lg:col-span-1 space-y-6">
          {/* Agent Status */}
          <GlassPanel variant="strong" glow="purple" scanlines>
            <div className="px-1 py-4 border-b border-hive-border/50 flex items-center justify-between">
              <h3 className="font-semibold text-hive-text flex items-center gap-2">
                <GlowRing size={16} color="purple" intensity={0.8} />
                Agent Status
              </h3>
              <span className="text-hive-textDim text-xs font-mono">{agents.length} agents</span>
            </div>
            <div className="p-1 space-y-3 max-h-[300px] overflow-y-auto">
              {agents.map(agent => (
                <AgentStatusCard key={agent.id} agent={agent} />
              ))}
            </div>
          </GlassPanel>

          {/* Agent Control Panel */}
          <GlassPanel variant="elevated" glow="green" className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-hive-text flex items-center gap-2">
                <GlowRing size={16} color="green" intensity={0.8} />
                Agent Control
              </h3>
            </div>
            <div className="space-y-3">
              <div className="flex items-center gap-2 px-2 py-2 glass rounded-xl border border-hive-border/30">
                <div className="flex-1">
                  <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">Hive Status</p>
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${activeAgents === agents.length ? 'bg-green animate-pulse' : activeAgents > 0 ? 'bg-yellow' : 'bg-hive-textDim'}`} />
                    <span className="text-sm font-mono text-gradient-cyan">
                      {activeAgents} / {agents.length} Active
                    </span>
                  </div>
                </div>
              </div>
              
              <div className="flex gap-2">
                {activeAgents < agents.length && (
                  <button
                    onClick={startAllAgents}
                    className="flex-1 glass px-3 py-2 rounded-xl border border-green/50 text-green font-medium text-sm hover:bg-green/10 transition-all flex items-center justify-center gap-2"
                    disabled={activeAgents === agents.length}
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path d="M5 3l14 9-14 9V3z" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>Start All</span>
                  </button>
                )}
                {activeAgents > 0 && (
                  <button
                    onClick={stopAllAgents}
                    className="flex-1 glass px-3 py-2 rounded-xl border border-red/50 text-red font-medium text-sm hover:bg-red/10 transition-all flex items-center justify-center gap-2"
                    disabled={activeAgents === 0}
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <rect x="6" y="4" width="4" height="16" strokeWidth="2" />
                      <rect x="14" y="4" width="4" height="16" strokeWidth="2" />
                    </svg>
                    <span>Stop All</span>
                  </button>
                )}
              </div>
              
              <div className="pt-2 border-t border-hive-border/30">
                <p className="text-hive-textDim text-[10px] font-mono text-center">
                  Auto-cycle: 60s · {activeAgents > 0 ? 'RUNNING' : 'IDLE'}
                </p>
              </div>
            </div>
          </GlassPanel>

          {/* Live Market Intelligence */}
          <GlassPanel variant="strong" glow="cyan" scanlines>
            <div className="px-1 py-4 border-b border-hive-border/50 flex items-center justify-between">
              <h3 className="font-semibold text-hive-text flex items-center gap-2">
                <GlowRing size={16} color="cyan" intensity={0.8} />
                Market Intelligence
              </h3>
              <span className="text-hive-textDim text-xs font-mono">{tokens.length} tokens</span>
            </div>
            <div className="p-1 divide-y divide-hive-border/30">
              {tokens.slice(0, 5).map((token) => (
                <div key={token.mint} className="px-1 py-3 hover:bg-hive-bgCardHover/50 transition-colors">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-green/20 to-cyan/20 flex items-center justify-center">
                        <span className="text-xs font-bold text-green">{token.symbol?.charAt(0) || '$'}</span>
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-sm truncate">{token.symbol || 'Unknown'}</p>
                        <p className="text-hive-textDim text-xs truncate">{token.mint.slice(0, 10)}...</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-sm text-gradient-cyan">${token.price?.toFixed(6) || '0'}</p>
                      <p className="text-hive-textDim text-[10px]">${(token.liquidity || 0).toLocaleString()} liq</p>
                    </div>
                  </div>
                </div>
              ))}
              {tokens.length === 0 && (
                <div className="px-1 py-6 text-center text-hive-textDim">
                  <GlowRing size={32} color="cyan" intensity={0.5} className="mx-auto mb-2" />
                  <p className="text-sm">Scanner running...</p>
                  <p className="text-xs mt-1">Fetches every 30s</p>
                </div>
              )}
            </div>
          </GlassPanel>

          {/* Validation Progress */}
          <ValidationProgress validationStatus={validationStatus} validationReport={validationReport} />
        </aside>
      </div>

      {/* Bottom Row - Full Width Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <RecentDecisions decisions={decisions} />
        <OpenPositionsList positions={positions} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <LiveTokens tokens={tokens} />
        <SystemHealth wsConnected={wsConnected} connectionMode={connectionMode} lastHeartbeat={lastHeartbeat} health={health} />
      </div>
      <div className="hive-safety-note"><span>◈</span> PAPER TRADING ENVIRONMENT · LIVE EXECUTION IS DISABLED · MARKET VALUES REFLECT THE BACKEND FEED</div>
    </div>
  );
}
