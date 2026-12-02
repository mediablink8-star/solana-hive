'use client';

import React, { useEffect, useMemo } from 'react';
import type { SpiderNode } from '@/types';
import { useSpiderStore, useDataStore } from '@/store';
import { GlassPanel } from '@/components/UI';

const NODE_COLORS: Record<string, string> = {
  '#00e5ff': '#00d9f5',
  '#b87dff': '#b87dff',
  '#00ff88': '#54e6a5',
  '#ff3366': '#ff718d',
  '#ff8800': '#e5a0ff',
};

const STATE_COLORS: Record<string, string> = {
  idle: '#64748b',
  active: '#22d3ee',
  thinking: '#b87dff',
  communicating: '#22d3ee',
  approving: '#54e6a5',
  rejecting: '#fb7185',
  executing: '#fbbf24',
};

const STATE_LABELS: Record<string, string> = {
  idle: 'IDLE',
  active: 'ACTIVE',
  thinking: 'THINKING',
  communicating: 'COMM',
  approving: 'APPROVED',
  rejecting: 'REJECTED',
  executing: 'EXECUTING',
};

function getPoint(node: SpiderNode) {
  return {
    x: 500 + node.position[0] * 8.4,
    y: 320 - node.position[1] * 6.4,
  };
}

export function SpiderHive({ onNodeClick }: { onNodeClick: (node: SpiderNode) => void }) {
  const nodes = useSpiderStore((state) => state.nodes);
  const edges = useSpiderStore((state) => state.edges);
  const hoveredNode = useSpiderStore((state) => state.hoveredNode);
  const setHoveredNode = useSpiderStore((state) => state.setHoveredNode);
  const agents = useDataStore((state) => state.agents);

  useEffect(() => {
    const store = useSpiderStore.getState();
    const toNodeState = (status: string): SpiderNode['state'] => {
      switch (status) {
        case 'analyzing': return 'thinking';
        case 'communicating': return 'communicating';
        case 'approving': return 'approving';
        case 'rejecting': return 'rejecting';
        case 'executing': return 'executing';
        default: return 'idle';
      }
    };

    agents.forEach((agent) => {
      const current = store.nodes.find((node) => node.id === agent.id);
      const nextState = toNodeState(agent.status);
      if (current && current.state !== nextState) {
        store.updateNodeState(agent.id, nextState);
      }
    });
  }, [agents]);

  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);

  return (
    <div className="relative h-full min-h-[390px] w-full overflow-hidden rounded-xl border border-purple-400/15 bg-[#080510]">
      <div className="pointer-events-none absolute inset-0 hive-grid-bg" />
      <div className="pointer-events-none absolute inset-0 hive-vignette" />
      <div className="absolute left-4 top-3 z-10 flex items-center gap-2">
        <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_10px_#22d3ee]" />
        <span className="font-mono text-[10px] tracking-[0.22em] text-cyan-100/70">HIVE NETWORK / LIVE TOPOLOGY</span>
      </div>
      <div className="absolute right-4 top-3 z-10 font-mono text-[10px] tracking-wider text-white/35">
        {nodes.length.toString().padStart(2, '0')} NODES · {edges.length.toString().padStart(2, '0')} LINKS
      </div>

      <svg
        viewBox="0 0 1000 640"
        role="img"
        aria-label="Interactive Solana Hive agent network map"
        className="relative z-[1] h-full min-h-[390px] w-full"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <radialGradient id="jarvisGlow">
            <stop offset="0%" stopColor="#b87dff" stopOpacity="0.35" />
            <stop offset="65%" stopColor="#8b5cf6" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="hiveLink" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#b87dff" stopOpacity="0.5" />
          </linearGradient>
          <filter id="hiveGlow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>

        {[90, 150, 210, 270].map((radius) => (
          <circle key={radius} cx="500" cy="320" r={radius} fill="none" stroke="#a78bfa" strokeOpacity="0.10" strokeDasharray="2 9" />
        ))}
        {Array.from({ length: 24 }, (_, index) => {
          const angle = (index / 24) * Math.PI * 2;
          return <line key={index} x1="500" y1="320" x2={500 + Math.cos(angle) * 295} y2={320 + Math.sin(angle) * 295} stroke="#8b5cf6" strokeOpacity="0.055" />;
        })}

        {edges.map((edge, index) => {
          const source = nodeById.get(edge.source);
          const target = nodeById.get(edge.target);
          if (!source || !target) return null;
          const a = getPoint(source);
          const b = getPoint(target);
          const active = edge.intensity > 0.15 || source.state !== 'idle' || target.state !== 'idle';
          return (
            <g key={`${edge.source}-${edge.target}-${index}`}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="url(#hiveLink)" strokeOpacity={active ? 0.65 : 0.22} strokeWidth={active ? 1.8 : 1} />
              <line className="hive-link-flow" x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#67e8f9" strokeOpacity={active ? 0.85 : 0.35} strokeWidth="1.5" strokeDasharray="3 15" style={{ animationDelay: `${index * -0.37}s` }} />
              {active && <circle r="3" fill="#67e8f9" filter="url(#hiveGlow)"><animateMotion dur={`${3 + index % 4}s`} repeatCount="indefinite" path={`M ${a.x} ${a.y} L ${b.x} ${b.y}`} /></circle>}
            </g>
          );
        })}

        <circle cx="500" cy="320" r="95" fill="url(#jarvisGlow)" />
        <circle cx="500" cy="320" r="65" fill="none" stroke="#b87dff" strokeOpacity="0.38" strokeDasharray="4 7" className="hive-orbit" />
        <circle cx="500" cy="320" r="48" fill="#100b20" stroke="#b87dff" strokeOpacity="0.8" strokeWidth="1.5" filter="url(#hiveGlow)" />
        <circle cx="500" cy="320" r="39" fill="none" stroke="#67e8f9" strokeOpacity="0.35" />
        <text x="500" y="316" textAnchor="middle" fill="#e9d5ff" fontSize="18" fontWeight="700" letterSpacing="2">J.A.R.V.I.S.</text>
        <text x="500" y="338" textAnchor="middle" fill="#a78bfa" fontSize="9" letterSpacing="2">CORE</text>

        {nodes.filter((node) => node.id !== 'jarvis').map((node) => {
          const point = getPoint(node);
          const color = NODE_COLORS[node.color] || '#67e8f9';
          const stateColor = STATE_COLORS[node.state] || color;
          const isHovered = hoveredNode === node.id;
          return (
            <g
              key={node.id}
              transform={`translate(${point.x} ${point.y})`}
              role="button"
              tabIndex={0}
              aria-label={`${node.name}, ${STATE_LABELS[node.state] || node.state}`}
              onClick={() => onNodeClick(node)}
              onMouseEnter={() => setHoveredNode(node.id)}
              onMouseLeave={() => setHoveredNode(null)}
              onFocus={() => setHoveredNode(node.id)}
              onBlur={() => setHoveredNode(null)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onNodeClick(node);
                }
              }}
              className="cursor-pointer outline-none"
            >
              <circle r={isHovered ? 36 : 31} fill={color} fillOpacity="0.08" stroke={color} strokeOpacity={isHovered ? 0.9 : 0.5} strokeWidth={isHovered ? 2 : 1.2} />
              <circle r="5" fill={stateColor} filter="url(#hiveGlow)" />
              {node.state !== 'idle' && <circle r="25" fill="none" stroke={stateColor} strokeOpacity="0.75" strokeDasharray="3 7" className="hive-orbit" />}
              <text y="48" textAnchor="middle" fill={isHovered ? '#ffffff' : '#e2e8f0'} fontSize="13" fontWeight="600">{node.name}</text>
              <text y="64" textAnchor="middle" fill="#94a3b8" fontSize="9" letterSpacing="1">{node.role.toUpperCase()}</text>
              <text y="-42" textAnchor="middle" fill={stateColor} fontSize="9" letterSpacing="1.5">{STATE_LABELS[node.state] || node.state.toUpperCase()}</text>
            </g>
          );
        })}
      </svg>

      <div className="pointer-events-none absolute bottom-3 left-0 right-0 z-10 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 px-3 font-mono text-[9px] tracking-wider text-white/45">
        <span className="flex items-center gap-1.5"><i className="h-1.5 w-1.5 rounded-full bg-slate-500" /> IDLE</span>
        <span className="flex items-center gap-1.5"><i className="h-1.5 w-1.5 rounded-full bg-violet-400" /> ANALYZING</span>
        <span className="flex items-center gap-1.5"><i className="h-1.5 w-1.5 rounded-full bg-cyan-300" /> COMMUNICATING</span>
        <span className="flex items-center gap-1.5"><i className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> APPROVED</span>
        <span className="text-white/30">SELECT AN AGENT TO INSPECT</span>
      </div>

      <style jsx>{`
        .hive-grid-bg {
          background-image: linear-gradient(rgba(139,92,246,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(139,92,246,.045) 1px, transparent 1px);
          background-size: 34px 34px;
          mask-image: radial-gradient(ellipse at center, black 20%, transparent 85%);
        }
        .hive-vignette { background: radial-gradient(ellipse at center, transparent 25%, rgba(3,2,8,.75) 100%); }
        .hive-link-flow { animation: link-flow 5s linear infinite; }
        .hive-orbit { transform-box: fill-box; transform-origin: center; animation: orbit 18s linear infinite; }
        @keyframes link-flow { to { stroke-dashoffset: -72; } }
        @keyframes orbit { to { transform: rotate(360deg); } }
        @media (prefers-reduced-motion: reduce) {
          .hive-link-flow, .hive-orbit { animation: none; }
        }
      `}</style>
    </div>
  );
}

export function SpiderHiveCanvas({ onNodeClick }: { onNodeClick: (node: SpiderNode) => void }) {
  return <SpiderHive onNodeClick={onNodeClick} />;
}
