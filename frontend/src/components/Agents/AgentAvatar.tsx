'use client';

import React from 'react';

const identity: Record<string, { emoji: string; tone: string; glow: string; title: string }> = {
  'Jarvis': { emoji: '🧠', tone: '#22d3ee', glow: 'rgba(34,211,238,.28)', title: 'Central intelligence' },
  'Token Scout': { emoji: '🛰️', tone: '#34d399', glow: 'rgba(52,211,153,.25)', title: 'Market explorer' },
  'Rug Detector': { emoji: '🛡️', tone: '#fb7185', glow: 'rgba(251,113,133,.25)', title: 'Security sentinel' },
  'Sentinel': { emoji: '🛡️', tone: '#fb7185', glow: 'rgba(251,113,133,.25)', title: 'Security sentinel' },
  'Technical Analyst': { emoji: '📈', tone: '#c084fc', glow: 'rgba(192,132,252,.25)', title: 'Chart specialist' },
  'Social Intelligence': { emoji: '🦜', tone: '#fb923c', glow: 'rgba(251,146,60,.25)', title: 'Social signals' },
  'Social Trend Hunter': { emoji: '🦜', tone: '#fb923c', glow: 'rgba(251,146,60,.25)', title: 'Trend hunter' },
  'Strategy Analyst': { emoji: '♟️', tone: '#22d3ee', glow: 'rgba(34,211,238,.25)', title: 'Strategist' },
  'Risk Manager': { emoji: '🚨', tone: '#f87171', glow: 'rgba(248,113,113,.25)', title: 'Risk authority' },
  'Guardian': { emoji: '🚨', tone: '#f87171', glow: 'rgba(248,113,113,.25)', title: 'Risk guardian' },
  'Execution Trader': { emoji: '⚡', tone: '#4ade80', glow: 'rgba(74,222,128,.25)', title: 'Execution specialist' },
  'Portfolio Manager': { emoji: '💎', tone: '#a78bfa', glow: 'rgba(167,139,250,.25)', title: 'Portfolio keeper' },
  'Risk Guardian': { emoji: '🚨', tone: '#f87171', glow: 'rgba(248,113,113,.25)', title: 'Risk guardian' },
};

export function AgentAvatar({ name, size = 48, active = false }: { name: string; size?: number; active?: boolean }) {
  const avatar = identity[name] || { emoji: '🤖', tone: '#a78bfa', glow: 'rgba(167,139,250,.25)', title: 'Hive specialist' };
  return (
    <span role="img" aria-label={`${name} avatar — ${avatar.title}`} title={`${name} · ${avatar.title}`}
      style={{ width: size, height: size, flex: '0 0 auto', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        borderRadius: size * .32, fontSize: size * .52, lineHeight: 1,
        background: `radial-gradient(circle at 30% 20%, ${avatar.glow}, rgba(12,10,26,.96) 75%)`,
        border: `1px solid ${avatar.tone}66`, boxShadow: active ? `0 0 18px ${avatar.glow}` : 'inset 0 0 12px rgba(255,255,255,.035)' }}>
      {avatar.emoji}
    </span>
  );
}
