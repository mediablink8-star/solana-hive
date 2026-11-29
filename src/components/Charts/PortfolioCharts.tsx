'use client';

import React, { useRef, useEffect, useMemo } from 'react';
import { clsx } from 'clsx';
import { GlassPanel, GlowRing } from '@/components/UI';

interface EquityCurveDataPoint {
  timestamp: string;
  equity: number;
  drawdown: number;
  pnl: number;
}

interface EquityCurveChartProps {
  data: EquityCurveDataPoint[];
  className?: string;
}

export function EquityCurveChart({ data, className = '' }: EquityCurveChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number>();
  const progressRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.length === 0) return;

    const ctx = canvas.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;
    
    const resize = () => {
      const rect = canvas.parentElement!.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.scale(dpr, dpr);
      draw(1);
    };

    let frame = 0;
    const animate = () => {
      frame++;
      progressRef.current = Math.min(progressRef.current + 0.008, 1);
      draw(progressRef.current);
      if (progressRef.current < 1) {
        animationRef.current = requestAnimationFrame(animate);
      }
    };

    const draw = (progress: number) => {
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      const visiblePoints = Math.floor(data.length * progress);
      const visibleData = data.slice(0, visiblePoints);
      
      if (visibleData.length < 2) return;

      ctx.clearRect(0, 0, width, height);

      const padding = { top: 20, right: 40, bottom: 40, left: 60 };
      const chartWidth = width - padding.left - padding.right;
      const chartHeight = height - padding.top - padding.bottom;

      // Find min/max for scaling
      const equities = visibleData.map(d => d.equity);
      const drawdowns = visibleData.map(d => d.drawdown);
      const pnls = visibleData.map(d => d.pnl);
      
      const maxEquity = Math.max(...equities);
      const minEquity = Math.min(...equities);
      const maxDrawdown = Math.max(...drawdowns);
      const maxPnl = Math.max(...pnls);
      const minPnl = Math.min(...pnls);

      const equityRange = maxEquity - minEquity || 1;
      const drawdownRange = maxDrawdown || 1;
      const pnlRange = Math.max(Math.abs(maxPnl), Math.abs(minPnl)) || 1;

      // Draw grid
      ctx.strokeStyle = 'rgba(26, 40, 66, 0.3)';
      ctx.lineWidth = 1;
      
      // Horizontal grid lines
      for (let i = 0; i <= 5; i++) {
        const y = padding.top + (chartHeight / 5) * i;
        ctx.beginPath();
        ctx.moveTo(padding.left, y);
        ctx.lineTo(padding.left + chartWidth, y);
        ctx.stroke();
      }
      
      // Vertical grid lines
      for (let i = 0; i <= 6; i++) {
        const x = padding.left + (chartWidth / 6) * i;
        ctx.beginPath();
        ctx.moveTo(x, padding.top);
        ctx.lineTo(x, padding.top + chartHeight);
        ctx.stroke();
      }

      // Draw equity curve
      const equityGradient = ctx.createLinearGradient(0, padding.top, 0, padding.top + chartHeight);
      equityGradient.addColorStop(0, 'rgba(0, 229, 255, 0.6)');
      equityGradient.addColorStop(1, 'rgba(0, 229, 255, 0.05)');

      ctx.beginPath();
      ctx.moveTo(padding.left, padding.top + chartHeight - ((visibleData[0].equity - minEquity) / equityRange) * chartHeight);
      
      for (let i = 1; i < visibleData.length; i++) {
        const x = padding.left + (i / (visibleData.length - 1)) * chartWidth;
        const y = padding.top + chartHeight - ((visibleData[i].equity - minEquity) / equityRange) * chartHeight;
        ctx.lineTo(x, y);
      }
      
      // Fill area under curve
      ctx.lineTo(padding.left + chartWidth, padding.top + chartHeight);
      ctx.lineTo(padding.left, padding.top + chartHeight);
      ctx.closePath();
      ctx.fillStyle = equityGradient;
      ctx.fill();

      // Draw equity line
      ctx.beginPath();
      ctx.moveTo(padding.left, padding.top + chartHeight - ((visibleData[0].equity - minEquity) / equityRange) * chartHeight);
      for (let i = 1; i < visibleData.length; i++) {
        const x = padding.left + (i / (visibleData.length - 1)) * chartWidth;
        const y = padding.top + chartHeight - ((visibleData[i].equity - minEquity) / equityRange) * chartHeight;
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Draw drawdown area
      const ddGradient = ctx.createLinearGradient(0, padding.top, 0, padding.top + chartHeight);
      ddGradient.addColorStop(0, 'rgba(255, 51, 102, 0.3)');
      ddGradient.addColorStop(1, 'rgba(255, 51, 102, 0.02)');

      ctx.beginPath();
      ctx.moveTo(padding.left, padding.top + chartHeight);
      for (let i = 0; i < visibleData.length; i++) {
        const x = padding.left + (i / (visibleData.length - 1)) * chartWidth;
        const dd = visibleData[i].drawdown;
        const y = padding.top + chartHeight - (dd / drawdownRange) * chartHeight * 0.3;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(padding.left + chartWidth, padding.top + chartHeight);
      ctx.closePath();
      ctx.fillStyle = ddGradient;
      ctx.fill();

      // Draw P&L bars at bottom
      const pnlHeight = 60;
      const pnlTop = padding.top + chartHeight + 10;
      
      for (let i = 0; i < visibleData.length; i++) {
        const x = padding.left + (i / (visibleData.length - 1)) * chartWidth;
        const barWidth = Math.max(1, chartWidth / visibleData.length * 0.8);
        const pnl = visibleData[i].pnl;
        const barHeight = Math.abs(pnl) / pnlRange * pnlHeight;
        const y = pnlTop + pnlHeight - (pnl >= 0 ? barHeight : 0);
        
        ctx.fillStyle = pnl >= 0 ? 'rgba(0, 255, 136, 0.6)' : 'rgba(255, 51, 102, 0.6)';
        ctx.fillRect(x - barWidth / 2, y, barWidth, barHeight);
      }
    };

    resize();
    animate();
    
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [data]);

  return (
    <GlassPanel variant="strong" glow="cyan" className={clsx('relative', className)}>
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-hive-text flex items-center gap-2">
          <GlowRing size={16} color="cyan" intensity={0.8} />
          Equity Curve
        </h3>
        <div className="flex items-center gap-4 text-xs font-mono">
          <span className="text-green">Equity</span>
          <span className="text-red">Drawdown</span>
          <span className="text-hive-textDim">P&L</span>
        </div>
      </div>
      <div className="h-[350px]" style={{ position: 'relative' }}>
        <canvas ref={canvasRef} className="w-full h-full" />
      </div>
    </GlassPanel>
  );
}

interface PositionAllocationDataPoint {
  mint: string;
  symbol: string;
  value: number;
  pnl: number;
  pnlPct: number;
  color: string;
}

interface PositionAllocationChartProps {
  data: PositionAllocationDataPoint[];
  className?: string;
}

export function PositionAllocationChart({ data, className = '' }: PositionAllocationChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number>();
  const progressRef = useRef(0);
  const hoverIndexRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.length === 0) return;

    const ctx = canvas.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;
    let animationProgress = 0;

    const resize = () => {
      const rect = canvas.parentElement!.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.scale(dpr, dpr);
      draw(Math.min(animationProgress, 1));
    };

    const animate = () => {
      animationProgress = Math.min(animationProgress + 0.015, 1);
      draw(animationProgress);
      if (animationProgress < 1) {
        animationRef.current = requestAnimationFrame(animate);
      }
    };

    const getSegment = (angle: number) => {
      let currentAngle = -Math.PI / 2;
      for (let i = 0; i < data.length; i++) {
        const segmentAngle = (data[i].value / data.reduce((sum, d) => sum + d.value, 0)) * Math.PI * 2;
        if (angle >= currentAngle && angle < currentAngle + segmentAngle) {
          return i;
        }
        currentAngle += segmentAngle;
      }
      return null;
    };

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left - rect.width / 2;
      const y = e.clientY - rect.top - rect.height / 2;
      const angle = Math.atan2(y, x);
      hoverIndexRef.current = getSegment(angle);
      draw(Math.min(animationProgress, 1));
    };

    const handleMouseLeave = () => {
      hoverIndexRef.current = null;
      draw(Math.min(animationProgress, 1));
    };

    const draw = (progress: number) => {
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      const centerX = width / 2;
      const centerY = height / 2;
      const radius = Math.min(width, height) / 2 - 20;

      ctx.clearRect(0, 0, width, height);

      const totalValue = data.reduce((sum, d) => sum + d.value, 0);
      let currentAngle = -Math.PI / 2;

      data.forEach((item, i) => {
        const segmentAngle = (item.value / totalValue) * Math.PI * 2 * progress;
        const isHovered = hoverIndexRef.current === i;
        const drawRadius = isHovered ? radius + 8 : radius;

        // Draw segment
        ctx.beginPath();
        ctx.moveTo(centerX, centerY);
        ctx.arc(centerX, centerY, drawRadius, currentAngle, currentAngle + segmentAngle);
        ctx.closePath();
        
        // Gradient fill
        const gradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, drawRadius);
        gradient.addColorStop(0, item.color + 'CC');
        gradient.addColorStop(1, item.color + '66');
        ctx.fillStyle = gradient;
        ctx.fill();

        // Border
        ctx.strokeStyle = item.color;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Label for large segments
        if (segmentAngle > 0.3) {
          const labelAngle = currentAngle + segmentAngle / 2;
          const labelX = centerX + Math.cos(labelAngle) * (drawRadius * 0.6);
          const labelY = centerY + Math.sin(labelAngle) * (drawRadius * 0.6);
          
          ctx.fillStyle = '#e8eff8';
          ctx.font = 'bold 11px JetBrains Mono';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(item.symbol, labelX, labelY);
        }

        currentAngle += segmentAngle;
      });

      // Center text
      ctx.fillStyle = '#e8eff8';
      ctx.font = 'bold 24px Space Grotesk';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${totalValue.toFixed(2)} SOL`, centerX, centerY - 8);
      
      ctx.font = '11px JetBrains Mono';
      ctx.fillStyle = '#7a8fa3';
      ctx.fillText('Total Allocated', centerX, centerY + 16);
    };

    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mouseleave', handleMouseLeave);
    
    resize();
    animate();
    
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('mousemove', handleMouseMove);
      canvas.removeEventListener('mouseleave', handleMouseLeave);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [data]);

  return (
    <GlassPanel variant="strong" glow="purple" className={clsx('relative', className)}>
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-hive-text flex items-center gap-2">
          <GlowRing size={16} color="purple" intensity={0.8} />
          Position Allocation
        </h3>
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-6">
        <div className="h-[350px]" style={{ position: 'relative' }}>
          <canvas ref={canvasRef} className="w-full h-full" />
        </div>
        <div className="space-y-2 max-h-[350px] overflow-y-auto">
          {data.map((item, i) => (
            <div key={item.mint} className="flex items-center gap-3 px-2 py-2 glass rounded-lg border border-hive-border/30 hover:border-current/30 transition-colors">
              <div 
                className="w-3 h-3 rounded-full flex-shrink-0" 
                style={{ backgroundColor: item.color }}
              />
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm truncate">{item.symbol}</p>
                <p className="text-hive-textDim text-xs font-mono">
                  {item.value.toFixed(4)} SOL ({(item.value / data.reduce((s, d) => s + d.value, 0) * 100).toFixed(1)}%)
                </p>
              </div>
              <div className="text-right">
                <p className={clsx('text-sm font-mono font-semibold', item.pnl >= 0 ? 'text-green' : 'text-red')}>
                  {item.pnl >= 0 ? '+' : ''}{item.pnl.toFixed(4)}
                </p>
                <p className={clsx('text-[10px] font-mono', item.pnl >= 0 ? 'text-green' : 'text-red')}>
                  {item.pnlPct >= 0 ? '+' : ''}{item.pnlPct.toFixed(2)}%
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </GlassPanel>
  );
}

interface PerformanceMetricsDataPoint {
  timestamp: string;
  winRate: number;
  profitFactor: number;
  sharpeRatio: number;
}

interface PerformanceMetricsChartProps {
  data: PerformanceMetricsDataPoint[];
  className?: string;
}

export function PerformanceMetricsChart({ data, className = '' }: PerformanceMetricsChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number>();
  const progressRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.length === 0) return;

    const ctx = canvas.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;

    const resize = () => {
      const rect = canvas.parentElement!.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.scale(dpr, dpr);
      draw(1);
    };

    let frame = 0;
    const animate = () => {
      frame++;
      progressRef.current = Math.min(progressRef.current + 0.01, 1);
      draw(progressRef.current);
      if (progressRef.current < 1) {
        animationRef.current = requestAnimationFrame(animate);
      }
    };

    const draw = (progress: number) => {
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      const visiblePoints = Math.floor(data.length * progress);
      const visibleData = data.slice(0, visiblePoints);
      
      if (visibleData.length < 2) return;

      ctx.clearRect(0, 0, width, height);

      const padding = { top: 20, right: 80, bottom: 40, left: 60 };
      const chartWidth = width - padding.left - padding.right;
      const chartHeight = height - padding.top - padding.bottom;

      // Metrics to plot
      const metrics = [
        { key: 'winRate', label: 'Win Rate %', color: '#00e5ff', max: 100 },
        { key: 'profitFactor', label: 'Profit Factor', color: '#00ff88', max: 5 },
        { key: 'sharpeRatio', label: 'Sharpe Ratio', color: '#b87dff', max: 3 },
      ];

      // Draw grid
      ctx.strokeStyle = 'rgba(26, 40, 66, 0.3)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 5; i++) {
        const y = padding.top + (chartHeight / 5) * i;
        ctx.beginPath();
        ctx.moveTo(padding.left, y);
        ctx.lineTo(padding.left + chartWidth, y);
        ctx.stroke();
      }

      metrics.forEach((metric, metricIndex) => {
        const values = visibleData.map(d => (d as any)[metric.key]);
        const maxVal = metric.max;
        
        // Draw line
        const gradient = ctx.createLinearGradient(0, padding.top, 0, padding.top + chartHeight);
        gradient.addColorStop(0, metric.color + '99');
        gradient.addColorStop(1, metric.color + '11');

        ctx.beginPath();
        ctx.moveTo(padding.left, padding.top + chartHeight - (values[0] / maxVal) * chartHeight);
        
        for (let i = 1; i < visibleData.length; i++) {
          const x = padding.left + (i / (visibleData.length - 1)) * chartWidth;
          const y = padding.top + chartHeight - (values[i] / maxVal) * chartHeight;
          ctx.lineTo(x, y);
        }

        // Fill area
        ctx.lineTo(padding.left + chartWidth, padding.top + chartHeight);
        ctx.lineTo(padding.left, padding.top + chartHeight);
        ctx.closePath();
        ctx.fillStyle = gradient;
        ctx.fill();

        // Draw line
        ctx.beginPath();
        ctx.moveTo(padding.left, padding.top + chartHeight - (values[0] / maxVal) * chartHeight);
        for (let i = 1; i < visibleData.length; i++) {
          const x = padding.left + (i / (visibleData.length - 1)) * chartWidth;
          const y = padding.top + chartHeight - (values[i] / maxVal) * chartHeight;
          ctx.lineTo(x, y);
        }
        ctx.strokeStyle = metric.color;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = metric.color;
        ctx.shadowBlur = 6;
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Latest value label
        const latestValue = values[values.length - 1];
        const labelX = padding.left + chartWidth + 10;
        const labelY = padding.top + chartHeight - (latestValue / maxVal) * chartHeight;
        
        ctx.fillStyle = metric.color;
        ctx.font = 'bold 11px JetBrains Mono';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${metric.label}: ${metric.key === 'winRate' ? latestValue.toFixed(1) : latestValue.toFixed(2)}`, labelX, labelY);
      });

      // X-axis labels
      ctx.fillStyle = '#7a8fa3';
      ctx.font = '10px JetBrains Mono';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i <= 5; i++) {
        const x = padding.left + (i / 5) * chartWidth;
        const idx = Math.floor((visibleData.length - 1) * (i / 5));
        const date = new Date(visibleData[idx]?.timestamp || Date.now());
        ctx.fillText(date.toLocaleDateString(), x, padding.top + chartHeight + 8);
      }
    };

    resize();
    animate();
    
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [data]);

  return (
    <GlassPanel variant="strong" glow="green" className={clsx('relative', className)}>
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-hive-text flex items-center gap-2">
          <GlowRing size={16} color="green" intensity={0.8} />
          Performance Metrics
        </h3>
      </div>
      <div className="h-[300px]" style={{ position: 'relative' }}>
        <canvas ref={canvasRef} className="w-full h-full" />
      </div>
    </GlassPanel>
  );
}

interface CandlestickDataPoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface TokenPriceChartProps {
  data: CandlestickDataPoint[];
  symbol: string;
  className?: string;
}

export function TokenPriceChart({ data, symbol, className = '' }: TokenPriceChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const crosshairRef = useRef<{ x: number; y: number } | null>(null);
  const animationRef = useRef<number>();
  const progressRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.length === 0) return;

    const ctx = canvas.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;

    const resize = () => {
      const rect = canvas.parentElement!.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.scale(dpr, dpr);
      draw(1);
    };

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      crosshairRef.current = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
      draw(Math.min(progressRef.current, 1));
    };

    const handleMouseLeave = () => {
      crosshairRef.current = null;
      draw(Math.min(progressRef.current, 1));
    };

    const animate = () => {
      progressRef.current = Math.min(progressRef.current + 0.01, 1);
      draw(progressRef.current);
      if (progressRef.current < 1) {
        animationRef.current = requestAnimationFrame(animate);
      }
    };

    const draw = (progress: number) => {
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      const visiblePoints = Math.floor(data.length * progress);
      const visibleData = data.slice(0, visiblePoints);
      
      if (visibleData.length < 2) return;

      ctx.clearRect(0, 0, width, height);

      const padding = { top: 20, right: 60, bottom: 80, left: 60 };
      const chartHeight = height - padding.top - padding.bottom - 60; // Leave space for volume
      const chartWidth = width - padding.left - padding.right;

      const prices = visibleData.map(d => d.close);
      const highs = visibleData.map(d => d.high);
      const lows = visibleData.map(d => d.low);
      const volumes = visibleData.map(d => d.volume);

      const maxPrice = Math.max(...highs);
      const minPrice = Math.min(...lows);
      const priceRange = maxPrice - minPrice || 1;
      const maxVolume = Math.max(...volumes);

      // Draw grid
      ctx.strokeStyle = 'rgba(26, 40, 66, 0.3)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 5; i++) {
        const y = padding.top + (chartHeight / 5) * i;
        ctx.beginPath();
        ctx.moveTo(padding.left, y);
        ctx.lineTo(padding.left + chartWidth, y);
        ctx.stroke();
      }

      // Draw candlesticks
      const candleWidth = Math.max(1, chartWidth / visibleData.length * 0.7);
      
      visibleData.forEach((candle, i) => {
        const x = padding.left + (i / (visibleData.length - 1)) * chartWidth;
        const isGreen = candle.close >= candle.open;
        const color = isGreen ? '#00ff88' : '#ff3366';
        
        // Wick
        const highY = padding.top + chartHeight - ((candle.high - minPrice) / priceRange) * chartHeight;
        const lowY = padding.top + chartHeight - ((candle.low - minPrice) / priceRange) * chartHeight;
        ctx.beginPath();
        ctx.moveTo(x, highY);
        ctx.lineTo(x, lowY);
        ctx.strokeStyle = color + '88';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Body
        const openY = padding.top + chartHeight - ((candle.open - minPrice) / priceRange) * chartHeight;
        const closeY = padding.top + chartHeight - ((candle.close - minPrice) / priceRange) * chartHeight;
        const bodyHeight = Math.abs(openY - closeY);
        const bodyY = Math.min(openY, closeY);
        
        ctx.fillStyle = color;
        ctx.fillRect(x - candleWidth / 2, bodyY, candleWidth, Math.max(1, bodyHeight));
      });

      // Draw volume bars at bottom
      const volumeTop = padding.top + chartHeight + 20;
      const volumeHeight = 50;
      
      visibleData.forEach((candle, i) => {
        const x = padding.left + (i / (visibleData.length - 1)) * chartWidth;
        const barWidth = Math.max(1, chartWidth / visibleData.length * 0.7);
        const barHeight = (candle.volume / maxVolume) * volumeHeight;
        const isGreen = candle.close >= candle.open;
        
        ctx.fillStyle = isGreen ? 'rgba(0, 255, 136, 0.5)' : 'rgba(255, 51, 102, 0.5)';
        ctx.fillRect(x - barWidth / 2, volumeTop + volumeHeight - barHeight, barWidth, barHeight);
      });

      // Draw crosshair
      if (crosshairRef.current) {
        const { x, y } = crosshairRef.current;
        if (x >= padding.left && x <= padding.left + chartWidth && y >= padding.top && y <= padding.top + chartHeight) {
          ctx.strokeStyle = 'rgba(0, 229, 255, 0.5)';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          
          // Vertical line
          ctx.beginPath();
          ctx.moveTo(x, padding.top);
          ctx.lineTo(x, padding.top + chartHeight + 20 + volumeHeight);
          ctx.stroke();
          
          // Horizontal line
          ctx.beginPath();
          ctx.moveTo(padding.left, y);
          ctx.lineTo(padding.left + chartWidth, y);
          ctx.stroke();
          
          ctx.setLineDash([]);

          // Price label
          const price = maxPrice - ((y - padding.top) / chartHeight) * priceRange;
          ctx.fillStyle = 'rgba(13, 20, 36, 0.9)';
          ctx.fillRect(padding.left + chartWidth + 5, y - 10, 80, 20);
          ctx.fillStyle = '#00e5ff';
          ctx.font = '11px JetBrains Mono';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(`$${price.toFixed(6)}`, padding.left + chartWidth + 10, y);
        }
      }

      // Y-axis labels (price)
      ctx.fillStyle = '#7a8fa3';
      ctx.font = '10px JetBrains Mono';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let i = 0; i <= 5; i++) {
        const y = padding.top + (i / 5) * chartHeight;
        const price = maxPrice - (i / 5) * priceRange;
        ctx.fillText(`$${price.toFixed(6)}`, padding.left - 10, y);
      }

      // X-axis labels (time)
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i <= 5; i++) {
        const x = padding.left + (i / 5) * chartWidth;
        const idx = Math.floor((visibleData.length - 1) * (i / 5));
        const date = new Date(visibleData[idx]?.time * 1000 || Date.now());
        ctx.fillText(date.toLocaleDateString(), x, padding.top + chartHeight + 20 + volumeHeight + 10);
      }

      // Volume label
      ctx.fillStyle = '#7a8fa3';
      ctx.font = '10px JetBrains Mono';
      ctx.textAlign = 'left';
      ctx.fillText('VOLUME', padding.left, volumeTop - 5);
    };

    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mouseleave', handleMouseLeave);
    
    resize();
    animate();
    
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('mousemove', handleMouseMove);
      canvas.removeEventListener('mouseleave', handleMouseLeave);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [data, symbol]);

  return (
    <GlassPanel variant="strong" glow="cyan" className={clsx('relative', className)}>
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-hive-text flex items-center gap-2">
          <GlowRing size={16} color="cyan" intensity={0.8} />
          {symbol} Price Action
        </h3>
      </div>
      <div className="h-[400px]" style={{ position: 'relative' }}>
        <canvas ref={canvasRef} className="w-full h-full cursor-crosshair" />
      </div>
    </GlassPanel>
  );
}