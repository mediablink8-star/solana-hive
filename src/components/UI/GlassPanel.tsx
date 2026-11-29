'use client';

import React from 'react';
import { clsx } from 'clsx';

export interface GlassPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'strong' | 'subtle' | 'elevated';
  glow?: 'none' | 'cyan' | 'purple' | 'green' | 'red' | 'gold' | 'yellow';
  scanlines?: boolean;
  borderFlow?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function GlassPanel({ 
  variant = 'default', 
  glow = 'none', 
  scanlines = false, 
  borderFlow = false, 
  children, 
  className = '',
  style,
  ...props 
}: GlassPanelProps) {
  const variantClasses = {
    default: 'glass',
    strong: 'glass-strong',
    subtle: 'glass-subtle',
    elevated: 'glass-elevated',
  };

  const glowClasses = {
    none: '',
    cyan: 'border-glow-cyan',
    purple: 'border-glow-purple',
    green: 'border-glow-green',
    red: 'border-glow-red',
    gold: 'border-glow-gold',
    yellow: 'border-glow-gold',
  };

  return (
    <div
      className={clsx(
        'relative rounded-2xl overflow-hidden transition-all duration-500',
        variantClasses[variant],
        glowClasses[glow],
        borderFlow && 'border-flow',
        scanlines && 'scanlines',
        className
      )}
      style={style}
      {...props}
    >
      {scanlines && <div className="absolute inset-0 pointer-events-none z-10" aria-hidden="true" />}
      <div className="relative z-20 p-5 lg:p-6">
        {children}
      </div>
    </div>
  );
}

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'strong' | 'elevated' | 'subtle';
  hoverGlow?: 'none' | 'cyan' | 'purple' | 'green' | 'red' | 'gold';
  children: React.ReactNode;
  className?: string;
}

export function GlassCard({ variant = 'default', hoverGlow = 'none', children, className = '', ...props }: GlassCardProps) {
  const variantClasses = {
    default: 'glass rounded-xl border border-hive-border/40',
    strong: 'glass-strong rounded-xl border border-hive-border/50',
    elevated: 'glass-elevated rounded-xl',
    subtle: 'glass rounded-xl border border-hive-border/30',
  };

  const hoverClasses = {
    none: 'hover:border-hive-borderBright/50 transition-all duration-300',
    cyan: 'hover:border-cyan/40 hover:border-glow-cyan transition-all duration-300',
    purple: 'hover:border-purple/40 hover:border-glow-purple transition-all duration-300',
    green: 'hover:border-green/40 hover:border-glow-green transition-all duration-300',
    red: 'hover:border-red/40 hover:border-glow-red transition-all duration-300',
    gold: 'hover:border-yellow/40 hover:border-glow-gold transition-all duration-300',
  };

  return (
    <div
      className={clsx(
        'p-5 transition-all duration-300 group',
        variantClasses[variant],
        hoverClasses[hoverGlow],
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface MetricCardProps {
  label: string;
  value: string | number;
  change?: string;
  trend?: 'up' | 'down' | 'neutral';
  icon?: React.ReactNode;
  glow?: 'cyan' | 'purple' | 'green' | 'red' | 'gold';
  className?: string;
}

export function MetricCard({ label, value, change, trend, icon, glow = 'cyan', className = '' }: MetricCardProps) {
  const glowMap = {
    cyan: 'border-glow-cyan',
    purple: 'border-glow-purple',
    green: 'border-glow-green',
    red: 'border-glow-red',
    gold: 'border-glow-gold',
  };

  return (
    <div className={clsx('glass p-5 rounded-2xl border border-hive-border/50 transition-all duration-300 group', glowMap[glow], className)}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">{label}</p>
          <p className="text-hive-text text-2xl lg:text-3xl font-bold font-mono tabular-nums">{value}</p>
          {change && (
            <p className={clsx(
              'text-xs font-mono mt-1 flex items-center gap-1',
              trend === 'up' ? 'text-green' : trend === 'down' ? 'text-red' : 'text-hive-textDim'
            )}>
              {trend === 'up' && <span className="text-green">▲</span>}
              {trend === 'down' && <span className="text-red">▼</span>}
              {trend === 'neutral' && <span className="text-hive-textDim">●</span>}
              {change}
            </p>
          )}
        </div>
        <div className="flex-shrink-0 opacity-50 group-hover:opacity-100 transition-opacity text-cyan">
          {icon}
        </div>
      </div>
    </div>
  );
}

export interface StatusBadgeProps {
  status: string;
  variant?: 'idle' | 'active' | 'thinking' | 'communicating' | 'approving' | 'rejecting' | 'executing' | 'green' | 'yellow' | 'orange' | 'red';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function StatusBadge({ status, variant, size = 'md', className = '' }: StatusBadgeProps) {
  const stateColors: Record<string, string> = {
    idle: 'hive-textDim',
    active: 'hive-cyan',
    thinking: 'hive-purple',
    communicating: 'hive-green',
    approving: 'hive-green',
    rejecting: 'hive-red',
    executing: 'hive-orange',
    green: 'hive-green',
    yellow: 'hive-yellow',
    orange: 'hive-orange',
    red: 'hive-red',
  };

  const stateLabels: Record<string, string> = {
    idle: 'IDLE',
    active: 'ACTIVE',
    thinking: 'THINKING',
    communicating: 'COMM',
    approving: 'APPROVE',
    rejecting: 'REJECT',
    executing: 'EXEC',
    green: 'HIGH',
    yellow: 'MED',
    orange: 'LOW',
    red: 'VERY LOW',
  };

  const sizeClasses = {
    sm: 'text-[9px] px-1.5 py-0.5',
    md: 'text-[10px] px-2 py-0.5',
    lg: 'text-xs px-3 py-1',
  };

  const displayVariant = variant || status;
  const color = stateColors[displayVariant] || 'hive-textDim';
  const label = stateLabels[displayVariant] || displayVariant.toUpperCase();

  return (
    <span className={clsx(
      'font-mono rounded-full border',
      `border-${color}/50 text-${color}`,
      sizeClasses[size],
      className
    )}>
      {label}
    </span>
  );
}

export interface DataFlowLineProps {
  className?: string;
  color?: 'cyan' | 'purple' | 'green' | 'red';
  vertical?: boolean;
}

export function DataFlowLine({ className = '', color = 'cyan', vertical = false }: DataFlowLineProps) {
  const colors = {
    cyan: 'stroke-cyan/50',
    purple: 'stroke-purple/50',
    green: 'stroke-green/50',
    red: 'stroke-red/50',
  };

  return (
    <svg 
      className={clsx('data-flow-line', vertical ? 'w-0.5 h-full' : 'h-0.5 w-full', className)} 
      viewBox="0 0 100 1" 
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <line 
        x1="0" y1="0" x2="100" y2="0" 
        className={clsx(colors[color], 'stroke-[2]')} 
        strokeDasharray="10 10"
      />
    </svg>
  );
}

export interface GlowRingProps {
  size?: number;
  color?: 'cyan' | 'purple' | 'green' | 'red' | 'gold' | 'yellow';
  intensity?: number;
  className?: string;
}

export function GlowRing({ size = 48, color = 'cyan', intensity = 1, className = '' }: GlowRingProps) {
  const colors = {
    cyan: '0, 229, 255',
    purple: '184, 125, 255',
    green: '0, 255, 136',
    red: '255, 51, 102',
    gold: '255, 215, 0',
    yellow: '255, 215, 0',
  };

  const rgb = colors[color];

  return (
    <div 
      className={clsx('relative', className)}
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        background: `radial-gradient(circle at center, rgba(${rgb}, ${0.15 * intensity}) 0%, rgba(${rgb}, ${0.05 * intensity}) 40%, transparent 70%)`,
        boxShadow: `0 0 ${size * 0.5}px rgba(${rgb}, ${0.3 * intensity}), 0 0 ${size}px rgba(${rgb}, ${0.15 * intensity})`,
      }}
      aria-hidden="true"
    />
  );
}