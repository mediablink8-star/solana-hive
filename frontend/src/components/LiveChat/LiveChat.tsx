'use client';

import React, { useRef, useEffect, useState, useMemo } from 'react';
import { useAgentChats } from '@/hooks/useApi';
import { useDecisions } from '@/hooks/useApi';
import { usePortfolio } from '@/hooks/useApi';
import { useWebSocket } from '@/hooks/useApi';
import { clsx } from 'clsx';
import { GlassPanel, GlowRing } from '@/components/UI';

type ChatMessage = {
  id: number;
  agent: string;
  message: string;
  type: 'info' | 'warning' | 'error' | 'decision' | 'trade' | 'analysis';
  relatedMint: string | null;
  timestamp: string;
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
  'SYSTEM': 'hive-gold',
};

const TYPE_ICONS: Record<string, React.ReactNode> = {
  info: (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" strokeWidth="1.5" />
      <path d="M12 16v-4M12 8h.01" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  warning: (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" strokeWidth="1.5" />
      <path d="M12 9v4M12 17h.01" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  error: (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" strokeWidth="1.5" />
      <path d="M15 9l-6 6M9 9l6 6" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  decision: (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path d="M9 11l3 3L22 4" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" strokeWidth="1.5" />
    </svg>
  ),
  trade: (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" strokeWidth="1.5" />
      <path d="M3 5v14a2 2 0 0 0 2 2h16v-4" strokeWidth="1.5" />
      <path d="M3 11h18" strokeWidth="1.5" />
    </svg>
  ),
  analysis: (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" strokeWidth="1.5" />
      <path d="M12 6v6l4 2" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
};

function LiveChatMessage({ message }: { message: ChatMessage }) {
  const color = AGENT_COLORS[message.agent] || 'hive-cyan';
  const time = new Date(message.timestamp).toLocaleTimeString();

  const typeColors: Record<string, string> = {
    info: 'text-cyan',
    warning: 'text-yellow',
    error: 'text-red',
    decision: 'text-purple',
    trade: 'text-green',
    analysis: 'text-blue',
  };

  return (
    <div className="flex gap-3 px-3 py-2 glass rounded-xl border border-hive-border/30 hover:border-current/30 transition-colors group">
      <div className={clsx('flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center', `bg-${color}/20`, color)}>
        <span className={clsx('font-bold text-xs', color)}>{message.agent.slice(0, 1)}</span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className={clsx('font-medium text-sm', color)}>{message.agent}</span>
          {TYPE_ICONS[message.type] || TYPE_ICONS.info}
          <span className={clsx('text-[10px] font-mono px-1.5 py-0.5 rounded-full', `bg-${typeColors[message.type]}/20`, typeColors[message.type])}>
            {message.type.toUpperCase()}
          </span>
          <span className="text-hive-textDim text-[10px] font-mono ml-auto">{time}</span>
        </div>
        <p className="text-hive-text text-sm truncate">{message.message}</p>
        {message.relatedMint && (
          <span className="text-hive-textDim text-[10px] font-mono mt-1 inline-block">
            {message.relatedMint.slice(0, 8)}...{message.relatedMint.slice(-4)}
          </span>
        )}
      </div>
    </div>
  );
}

export function LiveChatPanel() {
  const { agentChats, refetch, error: chatsError, lastUpdatedAt } = useAgentChats();
  const { decisions, error: decisionsError } = useDecisions();
  const { positions, portfolioConfig } = usePortfolio();
  const { wsConnected, connectionMode, lastHeartbeat } = useWebSocket();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [filter, setFilter] = useState<string>('all');

  // Combine chats, decisions, and trades into unified feed
  const unifiedFeed = useMemo(() => {
    const items: ChatMessage[] = [];

    // Add agent chats
    agentChats.forEach(chat => items.push(chat));

    // Add recent decisions as chat messages
    decisions.slice(0, 20).forEach(decision => {
      items.push({
        id: decision.id,
        agent: decision.agent,
        message: `${decision.recommendation} - ${decision.findings.slice(0, 120)}...`,
        type: 'decision',
        relatedMint: decision.mint,
        timestamp: decision.created_at,
      });
    });

    // Add position changes as trade messages
    positions.forEach(pos => {
      if (pos.unrealized_pnl && Math.abs(pos.unrealized_pnl) > 0.001) {
        items.push({
          id: pos.id + 100000,
          agent: 'Execution Trader',
          message: `${pos.unrealized_pnl >= 0 ? '📈' : '📉'} ${pos.symbol || pos.mint.slice(0, 8)} P&L: ${pos.unrealized_pnl >= 0 ? '+' : ''}${pos.unrealized_pnl.toFixed(4)} SOL (${pos.unrealized_pnl_pct?.toFixed(2) || '?'}%)`,
          type: 'trade',
          relatedMint: pos.mint,
          timestamp: pos.created_at,
        });
      }
    });

    // Sort by timestamp descending
    return items.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 100);
  }, [agentChats, decisions, positions]);

  const filteredFeed = useMemo(() => {
    if (filter === 'all') return unifiedFeed;
    if (filter === 'trades') return unifiedFeed.filter(m => m.type === 'trade');
    if (filter === 'decisions') return unifiedFeed.filter(m => m.type === 'decision');
    if (filter === 'analysis') return unifiedFeed.filter(m => m.type === 'analysis');
    if (filter === 'system') return unifiedFeed.filter(m => m.agent === 'SYSTEM');
    return unifiedFeed;
  }, [unifiedFeed, filter]);

  useEffect(() => {
    if (autoScroll && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [filteredFeed, autoScroll]);

  const totalUnrealized = positions.reduce((sum, p) => sum + (p.unrealized_pnl || 0), 0);
  const totalRealized = positions.reduce((sum, p) => sum + (p.realized_pnl || 0), 0);
  const feedError = chatsError || decisionsError;

  return (
    <GlassPanel variant="strong" glow="cyan" scanlines className="flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-3 border-b border-hive-border/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <GlowRing size={20} color="cyan" intensity={1} />
          <h3 className="font-semibold text-hive-text">Live Hive Feed</h3>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Connection Status */}
          <div className={clsx('flex items-center gap-2 px-3 py-1.5 rounded-full glass border', wsConnected ? 'border-green/50' : connectionMode === 'polling' ? 'border-cyan/50' : 'border-red/50')}>
            <GlowRing size={8} color={wsConnected ? 'green' : connectionMode === 'polling' ? 'cyan' : 'red'} intensity={wsConnected ? 1.5 : 1} />
            <span className={clsx('text-xs font-mono', wsConnected ? 'text-green' : connectionMode === 'polling' ? 'text-cyan' : 'text-red')}>
              {wsConnected ? 'LIVE' : connectionMode.toUpperCase()}
            </span>
          </div>

          {/* P&L Summary */}
          <div className="flex items-center gap-4 text-xs">
            <div className="flex items-center gap-1">
              <span className="text-hive-textDim">Unrealized:</span>
              <span className={clsx('font-mono', totalUnrealized >= 0 ? 'text-green' : 'text-red')}>
                {totalUnrealized >= 0 ? '+' : ''}{totalUnrealized.toFixed(4)} SOL
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-hive-textDim">Realized:</span>
              <span className={clsx('font-mono', totalRealized >= 0 ? 'text-green' : 'text-red')}>
                {totalRealized >= 0 ? '+' : ''}{totalRealized.toFixed(4)} SOL
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-hive-textDim">Balance:</span>
              <span className="font-mono text-gradient-cyan">{portfolioConfig?.balance.toFixed(4) || '0'} SOL</span>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="px-3 pb-3 border-b border-hive-border/30 flex gap-1 overflow-x-auto">
        {[
          { id: 'all', label: 'ALL', color: 'cyan' },
          { id: 'trades', label: 'TRADES', color: 'green' },
          { id: 'decisions', label: 'DECISIONS', color: 'purple' },
          { id: 'analysis', label: 'ANALYSIS', color: 'blue' },
          { id: 'system', label: 'SYSTEM', color: 'gold' },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className={clsx(
              'px-3 py-1.5 rounded-lg text-xs font-mono transition-all whitespace-nowrap',
              filter === tab.id
                ? `bg-${tab.color}/20 text-${tab.color} border border-${tab.color}/50`
                : 'text-hive-textDim hover:text-hive-text hover:bg-hive-bgCardHover/50'
            )}
          >
            {tab.label}
          </button>
        ))}

        <div className="flex-1" />

        {/* Auto-scroll toggle */}
        <label className="flex items-center gap-2 px-2 py-1.5 rounded-lg glass border border-hive-border/30 cursor-pointer">
          <input
            type="checkbox"
            checked={autoScroll}
            onChange={e => setAutoScroll(e.target.checked)}
            className="w-4 h-4 accent-cyan"
          />
          <span className="text-hive-textDim text-xs font-mono">Auto-scroll</span>
        </label>
      </div>

      {/* Message Feed */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        <div className="live-chat-feed" style={{ height: '100%' }}>
          {filteredFeed.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-hive-textDim py-8">
              <GlowRing size={48} color="cyan" intensity={0.5} className="mb-4" />
              <p className="text-sm font-mono">{feedError ? 'Hive feed unavailable' : 'Waiting for hive activity...'}</p>
              <p className="text-xs mt-1">{feedError || 'Agent activity refreshes automatically while polling.'}</p>
            </div>
          ) : (
            filteredFeed.map(message => (
              <LiveChatMessage key={message.id} message={message} />
            ))
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Footer */}
      <div className="px-3 py-2 border-t border-hive-border/30 flex items-center justify-between text-[10px] font-mono text-hive-textDim">
        <span>{filteredFeed.length} messages</span>
        <span>Last update: {lastUpdatedAt || lastHeartbeat ? new Date(lastUpdatedAt || lastHeartbeat!).toLocaleTimeString() : '—'}</span>
      </div>
    </GlassPanel>
  );
}