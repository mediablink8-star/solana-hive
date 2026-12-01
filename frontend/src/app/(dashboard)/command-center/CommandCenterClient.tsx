'use client';

import React, { Suspense, useState } from 'react';
import dynamic from 'next/dynamic';
import { useTokens, useAgents, useDecisions, usePortfolio, useValidation, useWebSocket, useHealth } from '@/hooks/useApi';
import { clsx } from 'clsx';
import type { Token, AgentDecision, Position, Agent } from '@/types';
import { 
  GlassPanel, 
  MetricCard, 
  StatusBadge, 
  GlassCard, 
  DataFlowLine,
  GlowRing 
} from '@/components/UI';

const SpiderHive = dynamic(() => import('@/components/SpiderHive').then(mod => mod.SpiderHive), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full glass flex items-center justify-center">
      <div className="text-center stagger-children">
        <div className="relative w-20 h-20 mx-auto mb-4">
          <div className="absolute inset-0 border-2 border-cyan/30 border-t-transparent rounded-full animate-spin" />
          <div className="absolute inset-4 border-2 border-purple/30 border-r-transparent rounded-full animate-spin" style={{ animationDirection: 'reverse', animationDuration: '1.5s' }} />
          <div className="absolute inset-8 border-2 border-green/30 border-b-transparent rounded-full animate-spin" />
        </div>
        <p className="text-hive-textMuted font-mono text-sm">Initializing Hive Network...</p>
      </div>
    </div>
  ),
});

const AGENT_ROLES: Record<string, string> = {
  'Token Scout': 'Market Discovery',
  'Rug Detector': 'Security Analysis',
  'Technical Analyst': 'Price Action',
  'Social Intelligence': 'Narrative Detection',
  'Strategy Analyst': 'Trade Strategy',
  'Risk Manager': 'Risk Authority',
  'Execution Trader': 'Trade Execution',
  'Portfolio Manager': 'Portfolio Ops',
};

const AGENT_COLORS: Record<string, string> = {
  'Token Scout': 'hive-green',
  'Rug Detector': 'hive-red',
  'Technical Analyst': 'hive-purple',
  'Social Intelligence': 'hive-orange',
  'Strategy Analyst': 'hive-cyan',
  'Risk Manager': 'hive-red',
  'Execution Trader': 'hive-green',
  'Portfolio Manager': 'hive-purple',
};

function AgentStatusCard({ agent }: { agent: Agent }) {
  const color = AGENT_COLORS[agent.name] || 'hive-cyan';
  const role = AGENT_ROLES[agent.name] || agent.role;
  
  const statusColors: Record<string, string> = {
    idle: 'hive-textDim',
    analyzing: 'hive-purple',
    communicating: 'hive-green',
    approving: 'hive-green',
    rejecting: 'hive-red',
    executing: 'hive-orange',
  };
  
  const statusLabels: Record<string, string> = {
    idle: 'IDLE',
    analyzing: 'ANALYZING',
    communicating: 'COMM',
    approving: 'APPROVE',
    rejecting: 'REJECT',
    executing: 'EXEC',
  };

  return (
    <GlassCard variant="strong" hoverGlow={color.replace('hive-', '') as any} className="group">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <div className="relative">
            <GlowRing size={16} color={color.replace('hive-', '') as any} intensity={agent.status !== 'idle' ? 2 : 0.5} />
            <div className={clsx('absolute inset-0 w-2 h-2 rounded-full', color, agent.status !== 'idle' && 'animate-pulse')} style={{ top: 7, left: 7 }} />
          </div>
          <div>
            <p className="font-medium text-sm">{agent.name}</p>
            <p className="text-hive-textDim text-xs">{role}</p>
          </div>
        </div>
        <StatusBadge status={agent.status} size="sm" />
      </div>
      {agent.currentTask && (
        <div className="text-hive-textDim text-xs font-mono px-3 py-2 glass rounded-lg border border-hive-border/30 mb-3">
          {agent.currentTask}
        </div>
      )}
      {agent.latestFindings && (
        <div className="text-hive-textMuted text-xs line-clamp-2 border-t border-hive-border/30 pt-3">
          {agent.latestFindings}
        </div>
      )}
    </GlassCard>
  );
}

function RecentDecisions({ decisions }: { decisions: AgentDecision[] }) {
  const recentDecisions = decisions.slice(0, 10);
  
  return (
    <GlassPanel variant="strong" glow="cyan" scanlines>
      <div className="px-1 py-4 border-b border-hive-border/50 flex items-center justify-between">
        <h3 className="font-semibold text-hive-text flex items-center gap-2">
          <GlowRing size={16} color="cyan" intensity={0.8} />
          Recent Decisions
        </h3>
        <span className="text-hive-textDim text-xs font-mono">{recentDecisions.length} decisions</span>
      </div>
      <div className="divide-y divide-hive-border/30">
        {recentDecisions.map((decision) => (
          <div key={decision.id} className="px-1 py-3 hover:bg-hive-bgCardHover/50 transition-colors">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative">
                  <span className={clsx(
                    'w-2 h-2 rounded-full relative z-10',
                    decision.recommendation === 'BUY' ? 'bg-green' :
                    decision.recommendation === 'REJECT' ? 'bg-red' : 'bg-yellow'
                  )} />
                </div>
                <div>
                  <p className="font-medium text-sm truncate max-w-[200px]">{decision.agent}</p>
                  <p className="text-hive-textDim text-xs font-mono truncate max-w-[200px]">{decision.mint.slice(0, 12)}...</p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-right">
                <span className={clsx(
                  'text-xs font-mono px-2 py-0.5 rounded-full',
                  decision.recommendation === 'BUY' ? 'bg-green/20 text-green border border-green/30' :
                  decision.recommendation === 'REJECT' ? 'bg-red/20 text-red border border-red/30' : 'bg-yellow/20 text-yellow border border-yellow/30'
                )}>
                  {decision.recommendation}
                </span>
                <span className="text-hive-textDim text-xs font-mono">
                  {(decision.confidence * 100).toFixed(0)}%
                </span>
                <span className="text-hive-textDim text-xs hidden sm:block">
                  {new Date(decision.created_at).toLocaleTimeString()}
                </span>
              </div>
            </div>
          </div>
        ))}
        {recentDecisions.length === 0 && (
          <div className="px-1 py-8 text-center text-hive-textDim">
            <GlowRing size={48} color="cyan" intensity={0.5} className="mx-auto mb-3" />
            <p>No decisions yet</p>
            <p className="text-xs mt-1">Run an analysis cycle to see agent decisions</p>
          </div>
        )}
      </div>
    </GlassPanel>
  );
}

function OpenPositionsList({ positions }: { positions: Position[] }) {
  if (positions.length === 0) {
    return (
      <GlassPanel variant="strong" glow="purple" scanlines className="text-center py-12">
        <div className="w-16 h-16 mx-auto mb-4 relative">
          <GlowRing size={64} color="purple" intensity={0.5} />
          <svg className="w-12 h-12 mx-auto text-hive-textDim absolute inset-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" strokeWidth="1.5" />
            <rect x="2" y="6" width="20" height="14" rx="2" strokeWidth="1.5" />
          </svg>
        </div>
        <p className="text-hive-textDim">No open positions</p>
        <p className="text-hive-textDim text-xs mt-1">Execute a paper trade to open a position</p>
      </GlassPanel>
    );
  }

  return (
    <GlassPanel variant="strong" glow="green" scanlines>
      <div className="px-1 py-4 border-b border-hive-border/50 flex items-center justify-between">
        <h3 className="font-semibold text-hive-text flex items-center gap-2">
          <GlowRing size={16} color="green" intensity={0.8} />
          Open Positions
        </h3>
        <span className="text-hive-textDim text-xs font-mono">{positions.length} positions</span>
      </div>
      <div className="divide-y divide-hive-border/30">
        {positions.map((position) => (
          <div key={position.id} className="px-1 py-3 hover:bg-hive-bgCardHover/50 transition-colors">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan/20 to-purple/20 flex items-center justify-center relative">
                  <GlowRing size={32} color="cyan" intensity={0.3} className="absolute" />
                  <svg className="w-4 h-4 text-cyan relative z-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="10" strokeWidth="1.5" />
                    <path d="M12 6v6l4 2" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </div>
                <div>
                  <p className="font-medium text-sm truncate max-w-[150px]">{position.mint.slice(0, 12)}...</p>
                  <p className="text-hive-textDim text-xs font-mono">
                    {position.qty.toFixed(4)} @ {position.entry_price.toFixed(6)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4 text-right min-w-[200px]">
                <div className="text-hive-textDim text-xs">
                  Invested: <span className="text-hive-text font-mono">{position.sol_invested.toFixed(4)} SOL</span>
                </div>
                {position.unrealized_pnl !== undefined && (
                  <span className={clsx(
                    'text-sm font-mono font-semibold',
                    position.unrealized_pnl >= 0 ? 'text-green' : 'text-red'
                  )}>
                    {position.unrealized_pnl >= 0 ? '+' : ''}{position.unrealized_pnl.toFixed(4)} SOL
                    {' '}
                    <span className="text-xs font-normal">({position.unrealized_pnl_pct?.toFixed(2)}%)</span>
                  </span>
                )}
                <span className="text-hive-textDim text-xs hidden md:block">
                  {new Date(position.created_at).toLocaleDateString()}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </GlassPanel>
  );
}

function LiveTokens({ tokens }: { tokens: Token[] }) {
  const topTokens = tokens.slice(0, 8);
  
  return (
    <GlassPanel variant="strong" glow="cyan" scanlines>
      <div className="px-1 py-4 border-b border-hive-border/50 flex items-center justify-between">
        <h3 className="font-semibold text-hive-text flex items-center gap-2">
          <GlowRing size={16} color="cyan" intensity={0.8} />
          Live Scanner
        </h3>
        <span className="text-hive-textDim text-xs font-mono">{tokens.length} tokens</span>
      </div>
      <div className="divide-y divide-hive-border/30">
        {topTokens.map((token) => (
          <div key={token.mint} className="px-1 py-3 hover:bg-hive-bgCardHover/50 transition-colors">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-green/20 to-cyan/20 flex items-center justify-center relative">
                  <GlowRing size={32} color="green" intensity={0.3} className="absolute" />
                  <span className="text-xs font-bold text-green relative z-10">{token.symbol?.charAt(0) || '$'}</span>
                </div>
                <div>
                  <p className="font-medium text-sm truncate max-w-[150px]">{token.symbol || 'Unknown'}</p>
                  <p className="text-hive-textDim text-xs font-mono truncate max-w-[150px]">{token.mint.slice(0, 12)}...</p>
                </div>
              </div>
              <div className="flex items-center gap-4 text-right min-w-[180px]">
                <span className="font-mono text-sm tabular-nums text-gradient-cyan">${token.price?.toFixed(6) || '0'}</span>
                <span className="text-hive-textDim text-xs font-mono">
                  ${(token.liquidity || 0).toLocaleString()}
                </span>
                <span className="text-hive-textDim text-xs hidden sm:block">
                  {new Date(token.updated_at).toLocaleTimeString()}
                </span>
              </div>
            </div>
          </div>
        ))}
        {topTokens.length === 0 && (
          <div className="px-1 py-8 text-center text-hive-textDim">
            <GlowRing size={48} color="cyan" intensity={0.5} className="mx-auto mb-3" />
            <p>No tokens discovered yet</p>
            <p className="text-xs mt-1">Scanner runs every 30s</p>
          </div>
        )}
      </div>
    </GlassPanel>
  );
}

function SystemHealth({ wsConnected, connectionMode, lastHeartbeat, health }: { 
  wsConnected: boolean; 
  connectionMode: 'polling' | 'websocket' | 'disconnected';
  lastHeartbeat: string | null;
  health: { status: string; time: string } | null;
}) {
  const modeColors = {
    polling: 'yellow',
    websocket: 'green',
    disconnected: 'red'
  };
  
  const modeLabels = {
    polling: 'POLLING MODE',
    websocket: 'WEBSOCKET',
    disconnected: 'OFFLINE'
  };
  
  const modeDescriptions = {
    polling: 'REST polling active (30s/10s/5s)',
    websocket: 'Real-time WebSocket connected',
    disconnected: 'No backend connection'
  };

  const healthItems = [
    { label: 'Backend API', status: wsConnected && health ? 'healthy' : 'degraded', color: wsConnected && health ? 'green' : 'red', text: wsConnected && health ? '● HEALTHY' : '● DEGRADED' },
    { label: 'Data Connection', status: connectionMode, color: modeColors[connectionMode], text: `● ${modeLabels[connectionMode]}` },
    { label: 'Database', status: wsConnected ? 'synced' : 'unknown', color: wsConnected ? 'green' : 'hive-textDim', text: wsConnected ? '● SYNCED' : '● UNKNOWN' },
    { label: 'Scanner', status: 'active', color: 'cyan', text: '● ACTIVE (30s)' },
    { label: 'Paper Trading', status: 'enabled', color: 'yellow', text: '● ENABLED' },
    { label: 'Live Trading', status: 'disabled', color: 'red', text: '● DISABLED' },
  ];

  return (
    <GlassPanel variant="strong" glow="gold" scanlines>
      <div className="px-1 py-4 border-b border-hive-border/50 flex items-center justify-between">
        <h3 className="font-semibold text-hive-text flex items-center gap-2">
          <GlowRing size={16} color="gold" intensity={0.8} />
          System Health
        </h3>
        <span className="text-hive-textDim text-xs font-mono">Last update: {lastHeartbeat ? new Date(lastHeartbeat).toLocaleTimeString() : new Date().toLocaleTimeString()}</span>
      </div>
      <div className="space-y-3">
        <div className="flex items-center justify-between text-sm px-1">
          <span className="text-hive-textDim">Connection Mode</span>
          <span className={clsx('font-mono', `text-${modeColors[connectionMode]}`)}>
            {modeLabels[connectionMode]}
          </span>
        </div>
        <div className="text-hive-textDim text-xs px-1">{modeDescriptions[connectionMode]}</div>
        <div className="border-t border-hive-border/30 pt-3 space-y-2">
          {healthItems.map((item) => (
            <div key={item.label} className="flex items-center justify-between text-sm group">
              <span className="text-hive-textDim group-hover:text-hive-text transition-colors">{item.label}</span>
              <span className={clsx('font-mono', `text-${item.color}`)}>
                {item.text}
              </span>
            </div>
          ))}
        </div>
      </div>
    </GlassPanel>
  );
}

function ValidationProgress({ validationStatus, validationReport }: { validationStatus: any; validationReport: any }) {
  return (
    <GlassPanel variant="strong" glow="purple" scanlines>
      <div className="px-1 py-4 border-b border-hive-border/50 flex items-center justify-between">
        <h3 className="font-semibold text-hive-text flex items-center gap-2">
          <GlowRing size={16} color="purple" intensity={0.8} />
          7-Day Validation
        </h3>
        {validationStatus && (
          <span className="text-hive-textDim text-xs font-mono">
            Day {Math.floor((Date.now() - new Date(validationStatus.start).getTime()) / (1000 * 60 * 60 * 24)) + 1}
          </span>
        )}
      </div>
      <div className="space-y-3">
        {validationStatus && (
          <>
            <div className="flex items-center justify-between text-sm px-1">
              <span className="text-hive-textDim">Tokens Discovered</span>
              <span className="font-mono text-gradient-cyan">{validationStatus.tokens}</span>
            </div>
            <div className="flex items-center justify-between text-sm px-1">
              <span className="text-hive-textDim">Experiment Started</span>
              <span className="font-mono">{new Date(validationStatus.start).toLocaleDateString()}</span>
            </div>
          </>
        )}
        {validationReport && (
          <>
            <div className="flex items-center justify-between text-sm px-1">
              <span className="text-hive-textDim">Total Decisions</span>
              <span className="font-mono">{validationReport.decisions}</span>
            </div>
            <div className="flex items-center justify-between text-sm px-1">
              <span className="text-hive-textDim">Total Positions</span>
              <span className="font-mono">{validationReport.positions}</span>
            </div>
          </>
        )}
        {!validationStatus && (
          <div className="text-center text-hive-textDim py-4 px-1">Loading validation data...</div>
        )}
      </div>
    </GlassPanel>
  );
}

export default function CommandCenterClient() {
  const { tokens, error: tokensError } = useTokens();
  const { agents, error: agentsError, startAllAgents, stopAllAgents } = useAgents();
  const { decisions } = useDecisions();
  const { portfolio, positions, portfolioConfig } = usePortfolio();
  const { fetchStatus, fetchReport } = useValidation();
  const { wsConnected, connectionMode, lastHeartbeat } = useWebSocket();
  const { health, error: healthError } = useHealth();

  const [validationStatus, setValidationStatus] = React.useState<{ start: string; tokens: number; now: string } | null>(null);
  const [validationReport, setValidationReport] = React.useState<{ tokens: number; decisions: number; positions: number; generatedAt: string } | null>(null);

  React.useEffect(() => {
    const loadValidation = async () => {
      const [status, report] = await Promise.all([fetchStatus(), fetchReport()]);
      if (status) setValidationStatus(status);
      if (report) setValidationReport(report);
    };
    loadValidation();
    const interval = setInterval(loadValidation, 30000);
    return () => clearInterval(interval);
  }, [fetchStatus, fetchReport]);

  const totalValue = portfolioConfig 
    ? portfolioConfig.balance + positions.reduce((sum, p) => sum + (p.unrealized_pnl || 0), 0)
    : 0;

  const dailyPnl = positions.reduce((sum, p) => sum + (p.unrealized_pnl || 0), 0);
  const deployedCapital = positions.reduce((sum, position) => sum + (position.sol_invested || 0), 0);
  const availableCapital = portfolioConfig?.balance || 0;
  const capitalBase = availableCapital + deployedCapital;
  const deployedPct = capitalBase > 0 ? Math.min(100, deployedCapital / capitalBase * 100) : 0;
  const positionLimit = portfolioConfig?.max_positions || 3;
  const positionUse = Math.min(100, positions.length / positionLimit * 100);
  const activeAgents = agents.filter(agent => agent.status !== 'idle').length;
  const latestDecision = decisions[0];

  return (
    <div className="space-y-6 lg:space-y-8 animate-fade-in-up">
      {/* Top Bar - System Identity & Status */}
      <GlassPanel variant="elevated" glow="cyan" className="px-6 py-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative">
              <GlowRing size={40} color="cyan" intensity={1.2} />
              <div className="absolute inset-0 flex items-center justify-center">
                <svg className="w-8 h-8 text-gradient-cyan" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M12 22V12M12 12L2 8.5M12 12L22 8.5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
            </div>
            <div>
              <h1 className="text-gradient-cyan font-display font-bold text-2xl lg:text-3xl tracking-tight">SOLANA HIVE</h1>
              <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider">PAPER TRADING · RULE-BASED MARKET INTELLIGENCE</p>
            </div>
          </div>
          
          <div className="flex items-center gap-4 flex-wrap">
            <GlassPanel variant="subtle" glow={connectionMode === 'websocket' ? 'green' : connectionMode === 'polling' ? 'yellow' : 'red'} className="px-4 py-2 flex items-center gap-2">
              <GlowRing size={12} color={connectionMode === 'websocket' ? 'green' : connectionMode === 'polling' ? 'yellow' : 'red'} intensity={connectionMode === 'polling' ? 2 : 1} />
              <span className={clsx('text-xs font-mono', connectionMode === 'websocket' ? 'text-green' : connectionMode === 'polling' ? 'text-yellow' : 'text-red')}>
                {connectionMode.toUpperCase()}
              </span>
            </GlassPanel>
            
            <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 glass rounded-full border border-hive-border/50">
              <span className="text-hive-textDim text-xs font-mono">SYSTEM</span>
              <span className="text-cyan font-mono text-xs">{health?.status?.toUpperCase() || 'CHECKING...'}</span>
            </div>
          </div>
        </div>
      </GlassPanel>

      {/* Key Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 stagger-children">
        <MetricCard
          label="Total Portfolio Value"
          value={`${totalValue.toFixed(4)} SOL`}
          change={`${dailyPnl >= 0 ? '+' : ''}${dailyPnl.toFixed(4)} SOL today`}
          trend={dailyPnl >= 0 ? 'up' : dailyPnl < 0 ? 'down' : 'neutral'}
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          glow="cyan"
        />
        <MetricCard
          label="Available Balance"
          value={`${portfolioConfig?.balance.toFixed(4) || '0'} SOL`}
          change={`Max ${(portfolioConfig?.max_alloc || 0.1) * 100}% per position`}
          trend="neutral"
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" strokeWidth="1.5" /><path d="M3 5v14a2 2 0 0 0 2 2h16v-4" strokeWidth="1.5" /><path d="M3 11h18" strokeWidth="1.5" /></svg>}
          glow="purple"
        />
        <MetricCard
          label="Open Positions"
          value={`${positions.length} / ${portfolioConfig?.max_positions || 3}`}
          change={positions.length >= (portfolioConfig?.max_positions || 3) ? 'Max reached' : 'Slots available'}
          trend={positions.length >= (portfolioConfig?.max_positions || 3) ? 'down' : 'neutral'}
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" strokeWidth="1.5" /><rect x="2" y="6" width="20" height="14" rx="2" strokeWidth="1.5" /></svg>}
          glow="green"
        />
        <MetricCard
          label="Today's Decisions"
          value={decisions.filter(d => new Date(d.created_at).toDateString() === new Date().toDateString()).length}
          change={decisions.length > 0 ? `${decisions.length} total` : 'No decisions yet'}
          trend="neutral"
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9 11l3 3L22 4" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" strokeWidth="1.5" /></svg>}
          glow="gold"
        />
      </div>

      <section className="cc-risk-grid" aria-label="Paper portfolio risk overview">
        <article className="cc-risk-card"><span className="cc-risk-label">CAPITAL DEPLOYED</span><strong>{deployedCapital.toFixed(4)} <small>SOL</small></strong><div className="cc-risk-track"><i style={{ width: `${deployedPct}%` }} /></div><span className="cc-risk-foot">{deployedPct.toFixed(1)}% of configured paper capital</span></article>
        <article className="cc-risk-card"><span className="cc-risk-label">POSITION UTILIZATION</span><strong>{positions.length} <small>/ {positionLimit}</small></strong><div className="cc-risk-track"><i style={{ width: `${positionUse}%` }} /></div><span className="cc-risk-foot">Configured maximum open positions</span></article>
        <article className="cc-risk-card"><span className="cc-risk-label">ACTIVE AGENT ROLES</span><strong>{activeAgents} <small>/ {agents.length}</small></strong><div className="cc-risk-track"><i style={{ width: `${agents.length ? activeAgents / agents.length * 100 : 0}%` }} /></div><span className="cc-risk-foot">Current backend-reported status</span></article>
        <article className="cc-risk-card cc-risk-decision"><span className="cc-risk-label">LATEST PIPELINE DECISION</span><strong>{latestDecision?.recommendation || '—'}</strong><span className="cc-risk-foot">{latestDecision ? `${latestDecision.agent} · ${Math.round(latestDecision.confidence * 100)}% confidence` : 'No decisions recorded'}</span></article>
      </section>

      {/* Main Grid - Hive Network Dominates */}
      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr_320px] gap-6">
        {/* Left Sidebar - Navigation */}
        <aside className="lg:col-span-1 space-y-6">
          <GlassPanel variant="strong" glow="cyan" scanlines className="p-4">
            <nav className="space-y-2">
              {[
                { id: 'command-center', label: 'Command Center', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2" strokeWidth="1.5" /><path d="M8 21h8M12 17v4" strokeWidth="1.5" strokeLinecap="round" /></svg> },
                { id: 'hive-network', label: 'Hive Network', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" strokeWidth="1.5" /><path d="M12 1v4M12 19v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" strokeWidth="1.5" strokeLinecap="round" /></svg> },
                { id: 'agent-hq', label: 'Agent HQ', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" strokeWidth="1.5" /><circle cx="9" cy="7" r="4" strokeWidth="1.5" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" strokeWidth="1.5" /></svg> },
                { id: 'live-chat', label: 'Live Chat', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" strokeWidth="1.5" /></svg> },
                { id: 'token-scanner', label: 'Token Scanner', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8" strokeWidth="1.5" /><path d="M21 21l-4.35-4.35" strokeWidth="1.5" strokeLinecap="round" /></svg> },
                { id: 'open-positions', label: 'Open Positions', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" strokeWidth="1.5" /><rect x="2" y="6" width="20" height="14" rx="2" strokeWidth="1.5" /></svg> },
                { id: 'trade-history', label: 'Trade History', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M3 3v18h18M3 3l18 18" strokeWidth="1.5" /></svg> },
                { id: 'portfolio-analytics', label: 'Portfolio', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M18 20V10M12 20V4M6 20v-6" strokeWidth="1.5" strokeLinecap="round" /></svg> },
                { id: 'risk-management', label: 'Risk Management', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" strokeWidth="1.5" /><path d="M12 9v4M12 17h.01" strokeWidth="1.5" strokeLinecap="round" /></svg> },
                { id: 'wallet', label: 'Wallet', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" strokeWidth="1.5" /><path d="M3 5v14a2 2 0 0 0 2 2h16v-4" strokeWidth="1.5" /><path d="M3 11h18" strokeWidth="1.5" /></svg> },
                { id: 'strategy-lab', label: 'Strategy Lab', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg> },
                { id: 'system-logs', label: 'System Logs', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" strokeWidth="1.5" /><path d="M16 13H8M16 17H8M10 9H8" strokeWidth="1.5" strokeLinecap="round" /></svg> },
                { id: 'validation-progress', label: 'Validation', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9 11l3 3L22 4" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" strokeWidth="1.5" /></svg> },
                { id: 'settings', label: 'Settings', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" strokeWidth="1.5" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" strokeWidth="1.5" /></svg> },
              ].map((item) => (
                <a 
                  key={item.id}
                  href={`/${item.id}`}
                  className="flex items-center gap-3 px-3 py-2.5 glass rounded-xl border border-hive-border/30 hover:border-cyan/30 hover:border-glow-cyan hover:bg-hive-bgCardHover/50 transition-all duration-300 group"
                >
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan/10 to-purple/10 flex items-center justify-center text-cyan group-hover:text-gradient-cyan transition-colors">
                    {item.icon}
                  </div>
                  <span className="font-medium text-sm text-hive-text group-hover:text-gradient-cyan transition-colors">{item.label}</span>
                </a>
              ))}
            </nav>
          </GlassPanel>
        </aside>

        {/* Center - Hive Network (DOMINATES) */}
        <main className="lg:col-span-1 space-y-6 min-w-0">
          <GlassPanel variant="elevated" glow="cyan" className="overflow-hidden" style={{ minHeight: '70vh' }}>
            <div className="px-4 py-3 border-b border-hive-border/50 flex items-center justify-between">
              <h3 className="font-semibold text-hive-text flex items-center gap-2">
                <GlowRing size={16} color="cyan" intensity={0.8} />
                Hive Network
              </h3>
              <div className="flex items-center gap-3">
                <span className="text-hive-textDim text-xs font-mono hidden sm:block">{activeAgents} / {agents.length} roles active</span>
                <GlowRing size={12} color="cyan" intensity={1.5} />
                <GlassPanel variant="subtle" glow={connectionMode === 'websocket' ? 'green' : 'yellow'} className="px-3 py-1 flex items-center gap-1.5">
                  <span className="text-[10px] font-mono">{connectionMode === 'websocket' ? 'LIVE' : 'POLLING'}</span>
                </GlassPanel>
              </div>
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
    </div>
  );
}