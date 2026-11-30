'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTokens, useAgents, useDecisions, usePortfolio, useValidation, useHealth } from '@/hooks/useApi';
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


function AgentSpiderNetwork() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    let frame = 0;
    let animationId = 0;
    let width = 0;
    let height = 0;
    let nodes: { x: number; y: number }[] = [];
    const colors = ['#67e8d0', '#8eb8ff', '#bd9cff', '#f3bd76', '#78d9a8', '#8bd5f5'];
    const spiders = Array.from({ length: 8 }, (_, index) => ({
      x: 0.08 + Math.random() * 0.84,
      y: 0.15 + Math.random() * 0.7,
      target: Math.floor(Math.random() * 18),
      progress: Math.random(),
      speed: 0.0007 + Math.random() * 0.00055,
      phase: Math.random() * Math.PI * 2,
      color: colors[index % colors.length],
      size: 2.4 + Math.random() * 1.1,
      trail: [] as { x: number; y: number }[],
    }));

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      const columns = Math.max(7, Math.floor(width / 105));
      const rows = 4;
      nodes = [];
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < columns; col++) {
          nodes.push({
            x: 24 + (col / Math.max(1, columns - 1)) * (width - 48),
            y: 24 + (row / (rows - 1)) * (height - 48),
          });
        }
      }
      spiders.forEach((spider, index) => {
        spider.target = (index * 3) % nodes.length;
        spider.x = nodes[spider.target]?.x ?? width / 2;
        spider.y = nodes[spider.target]?.y ?? height / 2;
        spider.progress = 0;
        spider.trail = [];
      });
    };

    const drawSpider = (x: number, y: number, angle: number, color: string, size: number, time: number) => {
      context.save();
      context.translate(x, y);
      context.rotate(angle);
      context.lineWidth = 1.15;
      context.strokeStyle = color;
      context.globalAlpha = 0.8;
      for (let leg = 0; leg < 8; leg++) {
        const side = leg < 4 ? -1 : 1;
        const row = leg % 4;
        const reach = row < 2 ? -1 : 1;
        const swing = Math.sin(time * 0.009 + leg * 0.85) * 2.2;
        const startX = (row - 1.5) * 0.42 * size;
        const startY = side * 0.8 * size;
        context.beginPath();
        context.moveTo(startX, startY);
        context.lineTo(startX + reach * 3.8 * size + swing, side * 2.9 * size);
        context.lineTo(startX + reach * 5.8 * size + swing, side * 5.0 * size);
        context.stroke();
      }
      context.globalAlpha = 0.18;
      context.fillStyle = color;
      context.beginPath();
      context.arc(0, 0, size * 4.5, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
      context.fillStyle = '#07121c';
      context.strokeStyle = color;
      context.lineWidth = 1.2;
      context.beginPath();
      context.ellipse(0, 0, size * 1.55, size * 1.9, 0, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = '#effffb';
      context.shadowColor = color;
      context.shadowBlur = 7;
      context.beginPath();
      context.arc(-size * 0.55, -size * 0.25, size * 0.27, 0, Math.PI * 2);
      context.arc(size * 0.55, -size * 0.25, size * 0.27, 0, Math.PI * 2);
      context.fill();
      context.restore();
    };

    const draw = (time: number) => {
      if (!context) return;
      frame++;
      context.clearRect(0, 0, width, height);

      // Fine network links between nearby nodes.
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i], b = nodes[j];
          const dx = a.x - b.x, dy = a.y - b.y;
          const distance = Math.hypot(dx, dy);
          if (distance > Math.max(115, width / 8)) continue;
          context.strokeStyle = 'rgba(107, 160, 177, 0.12)';
          context.lineWidth = 0.7;
          context.beginPath();
          context.moveTo(a.x, a.y);
          context.lineTo(b.x, b.y);
          context.stroke();
        }
      }

      nodes.forEach((node, index) => {
        const pulse = 0.45 + (Math.sin(time * 0.0015 + index) + 1) * 0.18;
        context.fillStyle = `rgba(119, 190, 195, ${pulse})`;
        context.beginPath();
        context.arc(node.x, node.y, 1.35, 0, Math.PI * 2);
        context.fill();
      });

      spiders.forEach((spider) => {
        if (!nodes.length) return;
        const target = nodes[spider.target % nodes.length];
        const dx = target.x - spider.x;
        const dy = target.y - spider.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 3) {
          spider.target = Math.floor(Math.random() * nodes.length);
          spider.progress = 0;
        } else {
          const step = Math.min(distance, spider.speed * Math.max(width, height) * 0.9);
          spider.x += (dx / distance) * step;
          spider.y += (dy / distance) * step;
        }
        const angle = Math.atan2(dy, dx);
        spider.trail.push({ x: spider.x, y: spider.y });
        if (spider.trail.length > 12) spider.trail.shift();
        if (spider.trail.length > 1) {
          context.beginPath();
          context.moveTo(spider.trail[0].x, spider.trail[0].y);
          spider.trail.slice(1).forEach(point => context.lineTo(point.x, point.y));
          context.strokeStyle = spider.color;
          context.globalAlpha = 0.24;
          context.lineWidth = 1.1;
          context.stroke();
          context.globalAlpha = 1;
        }
        drawSpider(spider.x, spider.y, angle, spider.color, spider.size, time + spider.phase * 100);
      });
      animationId = window.requestAnimationFrame(draw);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduceMotion) animationId = window.requestAnimationFrame(draw);
    else draw(0);

    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(animationId);
    };
  }, []);

  return (
    <section className="cc-network-panel" aria-label="Decorative animated agent network">
      <div className="cc-network-heading">
        <div>
          <div className="cc-section-kicker">AGENT ACTIVITY NETWORK</div>
          <h2>Hive intelligence mesh</h2>
          <p>Digital agents traversing a shared network</p>
        </div>
        <span className="cc-network-mode"><i /> VISUAL SIMULATION</span>
      </div>
      <canvas ref={canvasRef} className="cc-network-canvas" />
      <div className="cc-network-foot"><span>8 MOBILE AGENTS</span><span>NETWORK VISUALIZATION · NOT A LIVE EXECUTION FEED</span></div>
    </section>
  );
}

export default function CommandCenterClient() {
  const { tokens, error: tokensError, scanNow } = useTokens();
  const { agents, error: agentsError } = useAgents();
  const { decisions } = useDecisions();
  const { positions, portfolioConfig } = usePortfolio();
  const { fetchStatus, fetchReport } = useValidation();
  const { health, error: healthError } = useHealth();

  const [isScanning, setIsScanning] = useState(false);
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
    ? portfolioConfig.balance + positions.reduce((sum, p) => sum + p.sol_invested + (p.unrealized_pnl || 0), 0)
    : 0;
  const unrealizedPnl = positions.reduce((sum, p) => sum + (p.unrealized_pnl || 0), 0);
  const todayDecisions = decisions.filter(d => new Date(d.created_at).toDateString() === new Date().toDateString()).length;

  const runScan = async () => {
    if (isScanning) return;
    setIsScanning(true);
    try { await scanNow(); } finally { setIsScanning(false); }
  };

  const money = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 4 });
  const shortMint = (mint: string) => mint ? `${mint.slice(0, 5)}…${mint.slice(-5)}` : '—';

  return (
    <div className="cc-shell">
      <header className="cc-header">
        <div>
          <div className="cc-eyebrow"><span className="cc-live-dot" /> SOLANA HIVE <span className="cc-eyebrow-divider">/</span> PAPER TRADING TERMINAL</div>
          <h1 className="cc-title">Command center</h1>
          <p className="cc-subtitle">A clear view of market discovery, risk signals and simulated execution.</p>
        </div>
        <div className="cc-header-actions">
          <div className="cc-status"><span className={health?.status === 'ok' ? 'cc-status-dot good' : 'cc-status-dot warn'} />{health?.status === 'ok' ? 'API OPERATIONAL' : 'CHECKING API'}</div>
          <button className="cc-scan-button" onClick={runScan} disabled={isScanning}>
            <span className={isScanning ? 'cc-spin' : ''}>↻</span> {isScanning ? 'Scanning…' : 'Run market scan'}
          </button>
        </div>
      </header>

      {(tokensError || agentsError || healthError) && (
        <div className="cc-alert"><strong>Connection notice</strong><span>{tokensError || agentsError || healthError}</span></div>
      )}

      <section className="cc-metrics" aria-label="Portfolio overview">
        <article className="cc-metric cc-metric-primary">
          <div className="cc-metric-top"><span>PORTFOLIO EQUITY</span><span className="cc-metric-mark">01</span></div>
          <div className="cc-metric-value">{money(totalValue)} <small>SOL</small></div>
          <div className="cc-metric-foot">Paper account value · simulated</div>
        </article>
        <article className="cc-metric">
          <div className="cc-metric-top"><span>AVAILABLE BALANCE</span><span className="cc-metric-mark">02</span></div>
          <div className="cc-metric-value">{money(portfolioConfig?.balance || 0)} <small>SOL</small></div>
          <div className="cc-metric-foot">Unallocated paper funds</div>
        </article>
        <article className="cc-metric">
          <div className="cc-metric-top"><span>UNREALIZED P&amp;L</span><span className="cc-metric-mark">03</span></div>
          <div className={`cc-metric-value ${unrealizedPnl >= 0 ? 'positive' : 'negative'}`}>{unrealizedPnl >= 0 ? '+' : ''}{money(unrealizedPnl)} <small>SOL</small></div>
          <div className="cc-metric-foot">{positions.length} open simulated position{positions.length === 1 ? '' : 's'}</div>
        </article>
        <article className="cc-metric">
          <div className="cc-metric-top"><span>MARKET COVERAGE</span><span className="cc-metric-mark">04</span></div>
          <div className="cc-metric-value">{tokens.length.toLocaleString('en-US')} <small>TOKENS</small></div>
          <div className="cc-metric-foot">{todayDecisions} decisions recorded today</div>
        </article>
      </section>

      <AgentSpiderNetwork />

      <section className="cc-main-grid">
        <article className="cc-panel cc-market-panel">
          <div className="cc-panel-heading">
            <div><div className="cc-section-kicker">DISCOVERY FEED</div><h2>Market watch</h2><p>Highest-liquidity assets from the latest scan</p></div>
            <a className="cc-text-link" href="/token-scanner">Open scanner <span>↗</span></a>
          </div>
          <div className="cc-table-wrap">
            <table className="cc-table">
              <thead><tr><th>ASSET</th><th>PRICE</th><th>LIQUIDITY</th><th>24H CHANGE</th><th>UPDATED</th></tr></thead>
              <tbody>
                {tokens.slice(0, 7).map(token => (
                  <tr key={token.mint}>
                    <td><div className="cc-asset"><span className="cc-token-avatar">{(token.symbol || '?').slice(0, 1).toUpperCase()}</span><span><strong>{token.symbol || 'Unknown'}</strong><small>{shortMint(token.mint)}</small></span></div></td>
                    <td className="cc-number">${(token.price || 0).toLocaleString('en-US', { maximumSignificantDigits: 7 })}</td>
                    <td className="cc-number">${money(token.liquidity || 0)}</td>
                    <td><span className={`cc-change ${(token.priceChange24h || 0) >= 0 ? 'positive' : 'negative'}`}>{(token.priceChange24h || 0) >= 0 ? '+' : ''}{(token.priceChange24h || 0).toFixed(2)}%</span></td>
                    <td className="cc-muted">{token.updated_at ? new Date(token.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                  </tr>
                ))}
                {tokens.length === 0 && <tr><td colSpan={5} className="cc-empty">No market data yet. Run a scan to request the latest token feed.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="cc-panel-footer"><span><i className="cc-live-dot" /> Auto-refreshing market data</span><span>{tokens.length} assets tracked</span></div>
        </article>

        <article className="cc-panel cc-agents-panel">
          <div className="cc-panel-heading">
            <div><div className="cc-section-kicker">DECISION PIPELINE</div><h2>Agent roster</h2><p>Current status of the analysis roles</p></div>
            <a className="cc-text-link" href="/agent-hq">View all <span>↗</span></a>
          </div>
          <div className="cc-agent-list">
            {agents.map(agent => (
              <div className="cc-agent-row" key={agent.id}>
                <span className={`cc-agent-indicator ${agent.status === 'idle' ? 'idle' : 'active'}`} />
                <span className="cc-agent-name">{agent.name}</span>
                <span className={`cc-agent-state ${agent.status === 'idle' ? 'idle' : 'active'}`}>{agent.status}</span>
              </div>
            ))}
            {agents.length === 0 && <div className="cc-empty">Agent status is not available yet.</div>}
          </div>
          <div className="cc-agent-note"><span>i</span><p>These are rule-based analysis roles. They are not independent LLM agents.</p></div>
        </article>
      </section>

      <section className="cc-lower-grid">
        <article className="cc-panel">
          <div className="cc-panel-heading">
            <div><div className="cc-section-kicker">AUDIT TRAIL</div><h2>Recent decisions</h2><p>Latest recommendations generated by the analysis pipeline</p></div>
            <a className="cc-text-link" href="/system-logs">Activity log <span>↗</span></a>
          </div>
          <div className="cc-decision-list">
            {decisions.slice(0, 6).map(decision => (
              <div className="cc-decision-row" key={decision.id}>
                <span className={`cc-decision-tag ${decision.recommendation.toLowerCase()}`}>{decision.recommendation}</span>
                <span className="cc-decision-agent">{decision.agent}<small>{shortMint(decision.mint)}</small></span>
                <span className="cc-decision-confidence">{decision.confidence}%<small>confidence</small></span>
                <span className="cc-muted cc-decision-time">{new Date(decision.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            ))}
            {decisions.length === 0 && <div className="cc-empty">No decisions recorded. Run an analysis cycle from a token detail page.</div>}
          </div>
        </article>

        <article className="cc-panel">
          <div className="cc-panel-heading">
            <div><div className="cc-section-kicker">SIMULATED EXECUTION</div><h2>Open positions</h2><p>Exposure in the paper portfolio</p></div>
            <a className="cc-text-link" href="/open-positions">Positions <span>↗</span></a>
          </div>
          <div className="cc-position-list">
            {positions.slice(0, 5).map(position => (
              <div className="cc-position-row" key={position.id}>
                <span className="cc-position-symbol">{(position.symbol || '◎').slice(0, 1).toUpperCase()}</span>
                <span className="cc-position-name"><strong>{position.symbol || shortMint(position.mint)}</strong><small>{position.qty.toFixed(4)} units</small></span>
                <span className={`cc-position-pnl ${(position.unrealized_pnl || 0) >= 0 ? 'positive' : 'negative'}`}>{(position.unrealized_pnl || 0) >= 0 ? '+' : ''}{(position.unrealized_pnl || 0).toFixed(4)} SOL</span>
              </div>
            ))}
            {positions.length === 0 && <div className="cc-empty">No open positions. Paper trades will appear here.</div>}
          </div>
          <div className="cc-panel-footer"><span>Position limit</span><strong>{positions.length} / {portfolioConfig?.max_positions || 3}</strong></div>
        </article>
      </section>

      <footer className="cc-footer">
        <span><i className="cc-live-dot" /> BACKEND {health?.status === 'ok' ? 'HEALTHY' : 'STATUS UNKNOWN'}</span>
        <span>DATA MODE: AUTHENTICATED REST POLLING</span>
        <span>EXECUTION: PAPER ONLY · NO WALLET SIGNING</span>
      </footer>
    </div>
  );
}
