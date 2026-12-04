'use client';

import React, { useState, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useAgents, useDecisions, usePortfolio, useWebSocket } from '@/hooks/useApi';
import { clsx } from 'clsx';
import type { SpiderNode } from '@/types';
import { 
  GlassPanel, 
  GlassCard, 
  StatusBadge, 
  GlowRing,
  DataFlowLine 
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

function AgentDetailPanel({ node, agents, decisions, onClose }: {
  node: SpiderNode | null;
  agents: any[];
  decisions: any[];
  onClose: () => void;
}) {
  if (!node) return null;

  const agent = agents.find(a => a.id === node.id);
  const agentDecisions = decisions.filter(d => d.agent === node.name).slice(0, 20);
  
  const stateColors: Record<string, string> = {
    idle: 'hive-textDim',
    analyzing: 'hive-purple',
    communicating: 'hive-green',
    approving: 'hive-green',
    rejecting: 'hive-red',
    executing: 'hive-orange',
  };
  
  const stateLabels: Record<string, string> = {
    idle: 'IDLE',
    analyzing: 'ANALYZING',
    communicating: 'COMMUNICATING',
    approving: 'APPROVING',
    rejecting: 'REJECTING',
    executing: 'EXECUTING',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-end bg-black/50 backdrop-blur-sm p-4 md:p-0"
         onClick={onClose}
         role="dialog"
         aria-modal="true"
         aria-label={`${node.name} details`}>
      <div className="w-full md:w-96 lg:w-[420px] glass-strong border-l border-cyan/30 rounded-xl md:rounded-l-xl overflow-hidden animate-slide-in"
           onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b border-hive-border/50">
          <div className="flex items-center gap-3">
            <div className="relative">
              <GlowRing size={32} color={AGENT_COLORS[node.name]?.replace('hive-', '') as any || 'cyan'} intensity={agent?.status !== 'idle' ? 1.5 : 0.5} />
              <div className={clsx('absolute w-3 h-3 rounded-full', AGENT_COLORS[node.name] || 'hive-cyan', agent?.status !== 'idle' && 'animate-pulse')} style={{ top: 13, left: 13 }} />
            </div>
            <div>
              <p className="font-semibold text-hive-text">{node.name}</p>
              <p className="text-hive-textDim text-xs">{AGENT_ROLES[node.name] || node.role}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg glass flex items-center justify-center text-hive-textMuted hover:text-red transition-colors"
            aria-label="Close panel"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path d="M18 6L6 18M6 6l12 12" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto">
          {/* Current Status */}
          <GlassCard variant="strong" hoverGlow="cyan">
            <div className="flex items-center justify-between mb-2">
              <span className="text-hive-textDim text-xs font-mono uppercase tracking-wider">Current State</span>
              <StatusBadge status={agent?.status || 'idle'} size="md" />
            </div>
            {agent?.currentTask && (
              <p className="text-hive-textDim text-sm font-mono">{agent.currentTask}</p>
            )}
            {!agent?.currentTask && agent?.status === 'idle' && (
              <p className="text-hive-textDim text-sm">Waiting for task assignment...</p>
            )}
          </GlassCard>

          {/* Latest Findings */}
          {agent?.latestFindings && (
            <GlassCard variant="strong" hoverGlow="purple">
              <span className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-2 block">Latest Findings</span>
              <p className="text-hive-text text-sm">{agent.latestFindings}</p>
            </GlassCard>
          )}

          {/* Recent Decisions */}
          <GlassCard variant="strong" hoverGlow="green">
            <div className="flex items-center justify-between mb-3">
              <span className="text-hive-textDim text-xs font-mono uppercase tracking-wider">Recent Decisions</span>
              <span className="text-hive-textDim text-xs">{agentDecisions.length} total</span>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {agentDecisions.length > 0 ? (
                agentDecisions.map((decision) => (
                  <div key={decision.id} className="flex items-center justify-between gap-3 px-3 py-2 glass rounded-lg border border-hive-border/30">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={clsx(
                        'w-1.5 h-1.5 rounded-full',
                        decision.recommendation === 'BUY' ? 'bg-green' :
                        decision.recommendation === 'REJECT' ? 'bg-red' : 'bg-yellow'
                      )} />
                      <span className="text-xs font-mono truncate max-w-[120px]">{decision.mint.slice(0, 10)}...</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={clsx(
                        'text-[10px] font-mono px-1.5 py-0.5 rounded-full',
                        decision.recommendation === 'BUY' ? 'bg-green/20 text-green border border-green/30' :
                        decision.recommendation === 'REJECT' ? 'bg-red/20 text-red border border-red/30' : 'bg-yellow/20 text-yellow border border-yellow/30'
                      )}>
                        {decision.recommendation}
                      </span>
                      <span className="text-hive-textDim text-[10px] font-mono">
                        {(decision.confidence * 100).toFixed(0)}%
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-hive-textDim text-sm text-center py-4">No decisions yet</p>
              )}
            </div>
          </GlassCard>

          {/* Recorded recommendation summary */}
          <GlassCard variant="strong" hoverGlow="gold">
            <span className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-3 block">Recorded recommendation summary</span>
            <p className="text-hive-text text-sm">{agentDecisions.length} recommendations recorded for this role.</p>
            <p className="mt-2 text-hive-textDim text-xs">
              {agentDecisions.length
                ? `Average confidence: ${(agentDecisions.reduce((sum, decision) => sum + decision.confidence, 0) / agentDecisions.length * 100).toFixed(1)}%`
                : 'No recommendations recorded yet.'}
            </p>
            <p className="mt-2 text-hive-textDim text-xs">Trade-performance attribution is unavailable until positions are closed.</p>
          </GlassCard>
        </div>
      </div>
    </div>
  );
}

function NetworkStatCard({ label, value, icon, color, gradient }: { 
  label: string; 
  value: string | number; 
  icon: React.ReactNode; 
  color: string;
  gradient: string;
}) {
  return (
    <GlassCard variant="elevated" hoverGlow={color.replace('hive-', '') as any} className="stagger-children">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider">{label}</p>
          <p className="text-2xl font-bold font-mono bg-gradient-to-r bg-clip-text text-transparent" style={{ backgroundImage: gradient }}>{value}</p>
        </div>
        <div className="w-12 h-12 rounded-xl bg-gradient-to-br flex items-center justify-center" style={{ backgroundImage: gradient }}>
          {icon}
        </div>
      </div>
    </GlassCard>
  );
}

export default function HiveNetworkClient() {
  const { agents } = useAgents();
  const { decisions } = useDecisions();
  const { positions } = usePortfolio();
  const { connectionMode } = useWebSocket();
  const activeAgents = agents.filter((agent) => agent.status !== 'idle').length;
  const [selectedNode, setSelectedNode] = useState<SpiderNode | null>(null);

  return (
    <div className="hive-network-page space-y-6 lg:space-y-8 animate-fade-in-up">
      {/* Page Header */}
      <div className="flex items-center justify-between flex-wrap gap-4 stagger-children">
        <div>
          <h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl tracking-tight">Hive Network</h1>
          <p className="text-hive-textDim mt-1 text-lg">Living agent web · node states synced from backend</p>
        </div>
        <div className="flex items-center gap-4">
          <GlassPanel variant="subtle" glow={connectionMode === 'websocket' ? 'green' : connectionMode === 'polling' ? 'yellow' : 'red'} className="px-4 py-2 flex items-center gap-2">
            <GlowRing size={12} color={connectionMode === 'websocket' ? 'green' : connectionMode === 'polling' ? 'yellow' : 'red'} intensity={connectionMode === 'polling' ? 2 : 1} />
            <span className={clsx('text-xs font-mono', connectionMode === 'websocket' ? 'text-green' : connectionMode === 'polling' ? 'text-yellow' : 'text-red')}>
              {connectionMode.toUpperCase()}
            </span>
          </GlassPanel>
          <span className="text-hive-textDim text-xs font-mono hidden sm:block">{connectionMode === "websocket" ? "WEBSOCKET STREAM · AGENT STATES SYNCED" : connectionMode === "polling" ? "REST POLLING · AGENT STATES SYNCED" : "CONNECTION OFFLINE · LAST KNOWN ROLE MAP"}</span>
        </div>
      </div>

      {/* Main Network View */}
      <GlassPanel variant="elevated" glow="purple" className="hive-web-panel relative overflow-hidden">
        <div className="hive-web-heading absolute top-4 left-5 z-10">
          <span>HIVE TOPOLOGY / 01</span>
          <strong>NEURAL WEB FIELD</strong>
          <small>{activeAgents} ACTIVE · {agents.length - activeAgents} IDLE · {decisions.length} RECORDED DECISIONS</small>
        </div>
        <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
          <GlassPanel variant="subtle" className="px-4 py-2 flex items-center gap-2">
            <span className="text-hive-textDim text-xs font-mono">{agents.length} AGENT NODES</span>
            <GlowRing size={12} color="cyan" intensity={1.5} />
          </GlassPanel>
        </div>
        <div className="h-[70vh] lg:h-[80vh] p-4">
          <SpiderHive 
            onNodeClick={(node) => setSelectedNode(node)} 
          />
        </div>
        
        {/* Legend */}
        <div className="absolute bottom-4 left-4 right-4 px-4">
          <GlassPanel variant="strong" glow="purple" scanlines className="hive-web-legend px-4 py-3">
            <div className="flex items-center gap-4 flex-wrap justify-center">
              <span className="text-hive-text font-semibold text-sm">WEB NODES</span>
              {[
                { name: 'JARVIS', color: 'cyan', role: 'Central Intelligence' },
                { name: 'Token Scout', color: 'green', role: 'Market Discovery' },
                { name: 'Rug Detector', color: 'red', role: 'Security' },
                { name: 'Technical Analyst', color: 'purple', role: 'Price Action' },
                { name: 'Social Intelligence', color: 'orange', role: 'Narrative' },
                { name: 'Strategy Analyst', color: 'cyan', role: 'Strategy' },
                { name: 'Risk Manager', color: 'red', role: 'Risk Authority' },
                { name: 'Execution Trader', color: 'green', role: 'Execution' },
                { name: 'Portfolio Manager', color: 'purple', role: 'Portfolio' },
              ].map((agent) => (
                <span key={agent.name} className="flex items-center gap-1.5 text-sm group">
                  <div className="relative">
                    <GlowRing size={16} color={agent.color as any} intensity={0.8} />
                    <span className={clsx('absolute w-2 h-2 rounded-full', `hive-${agent.color}`)} style={{ top: 7, left: 7 }} />
                  </div>
                  <span className="font-medium group-hover:text-gradient-cyan transition-colors">{agent.name}</span>
                </span>
              ))}
            </div>
          </GlassPanel>
        </div>
      </GlassPanel>

      {/* Agent Detail Panel */}
      <AgentDetailPanel
        node={selectedNode}
        agents={agents}
        decisions={decisions}
        onClose={() => setSelectedNode(null)}
      />

      {/* Network Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 stagger-children">
        <NetworkStatCard
          label="Registered Roles"
          value={agents.length}
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" strokeWidth="1.5" /><circle cx="9" cy="7" r="4" strokeWidth="1.5" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" strokeWidth="1.5" /></svg>}
          color="hive-cyan"
          gradient="linear-gradient(135deg, #00e5ff, #00a8c8)"
        />
        <NetworkStatCard
          label="Non-idle Roles"
          value={activeAgents}
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" strokeWidth="1.5" /><path d="M12 1v4M12 19v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" strokeWidth="1.5" strokeLinecap="round" /></svg>}
          color="hive-green"
          gradient="linear-gradient(135deg, #00ff88, #00cc6a)"
        />
        <NetworkStatCard
          label="Recorded Decisions"
          value={decisions.length}
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" strokeWidth="1.5" /></svg>}
          color="hive-purple"
          gradient="linear-gradient(135deg, #b87dff, #8a5ad4)"
        />
        <NetworkStatCard
          label="Open Positions"
          value={positions.length}
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" strokeWidth="1.5" /><path d="M12 6v6l4 2" strokeWidth="1.5" strokeLinecap="round" /></svg>}
          color="hive-orange"
          gradient="linear-gradient(135deg, #ff8800, #ffaa33)"
        />
      </div>
    </div>
  );
}