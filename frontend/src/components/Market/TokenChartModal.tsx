'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createChart, type IChartApi, type ISeriesApi, type CandlestickData, type HistogramData, type UTCTimestamp } from 'lightweight-charts';
import type { Token } from '@/types';
import { api, type TokenChartResponse } from '@/lib/api';

const TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;

function formatPrice(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '—';
  return value < 0.000001 ? value.toExponential(3) : value.toLocaleString(undefined, { maximumFractionDigits: value < 0.01 ? 8 : 6 });
}

function formatUsd(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value) || value < 0) return '—';
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${value.toFixed(2)}`;
}

export default function TokenChartModal({ token, onClose }: { token: Token | null; onClose: () => void }) {
  const chartElement = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const [timeframe, setTimeframe] = useState<(typeof TIMEFRAMES)[number]>('5m');
  const [data, setData] = useState<TokenChartResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !chartElement.current) return;
    const chart = createChart(chartElement.current, {
      width: chartElement.current.clientWidth,
      height: 390,
      layout: { background: { color: 'transparent' }, textColor: '#a99bbd', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
      grid: { vertLines: { color: 'rgba(139,92,246,0.08)' }, horzLines: { color: 'rgba(139,92,246,0.08)' } },
      rightPriceScale: { borderColor: 'rgba(139,92,246,0.2)' },
      timeScale: { borderColor: 'rgba(139,92,246,0.2)', timeVisible: true, secondsVisible: timeframe === '1m' },
      crosshair: { vertLine: { color: 'rgba(34,211,238,0.35)' }, horzLine: { color: 'rgba(34,211,238,0.35)' } },
      handleScroll: true,
      handleScale: true,
    });
    const candles = chart.addCandlestickSeries({
      upColor: '#35d6a0',
      downColor: '#ff5e83',
      borderVisible: false,
      wickUpColor: '#35d6a0',
      wickDownColor: '#ff5e83',
      priceLineColor: '#22d3ee',
    });
    const volume = chart.addHistogramSeries({
      color: 'rgba(34,211,238,0.35)',
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
      lastValueVisible: false,
      priceLineVisible: false,
    });
    chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    chartRef.current = chart;
    candleSeriesRef.current = candles;
    volumeSeriesRef.current = volume;

    const resize = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width && chartRef.current) chartRef.current.applyOptions({ width });
    });
    resize.observe(chartElement.current);
    return () => {
      resize.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, [token?.mint, timeframe]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const result = await api.getTokenChart(token.mint, timeframe);
        if (!active) return;
        setData(result);
        setError(result.stale ? 'GeckoTerminal is unavailable. Showing the last cached candles, marked stale.' : result.unavailable || !result.candles.length ? 'GeckoTerminal has no candle history for this token and timeframe.' : null);
        const shouldFitInitialData = !candleSeriesRef.current?.data().length;
        candleSeriesRef.current?.setData(result.candles.map((candle) => ({
          time: candle.time as UTCTimestamp,
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
        } satisfies CandlestickData<UTCTimestamp>)));
        volumeSeriesRef.current?.setData(result.candles.map((candle) => ({
          time: candle.time as UTCTimestamp,
          value: candle.volume,
          color: candle.close >= candle.open ? 'rgba(53,214,160,0.35)' : 'rgba(255,94,131,0.35)',
        } satisfies HistogramData<UTCTimestamp>)));
        if (result.candles.length && shouldFitInitialData) chartRef.current?.timeScale().fitContent();
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load real market history');
        setData(null);
        candleSeriesRef.current?.setData([]);
        volumeSeriesRef.current?.setData([]);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    // Chart history changes more slowly than spot prices; keep upstream request volume low.
    const interval = setInterval(() => void load(), 60000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [token?.mint, timeframe]);

  useEffect(() => {
    if (!token) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [token, onClose]);

  if (!token) return null;
  const latest = data?.candles[data.candles.length - 1];
  const change = latest && latest.open > 0 ? ((latest.close - latest.open) / latest.open) * 100 : null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#03030a]/85 backdrop-blur-md p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }} role="dialog" aria-modal="true" aria-label={`${token.symbol} price chart`}>
      <section className="w-full max-w-6xl max-h-[94vh] overflow-y-auto rounded-2xl border border-violet-400/25 bg-[#090914] shadow-[0_0_80px_rgba(124,58,237,0.18)]">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-violet-400/15 px-5 py-4 sm:px-7">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/20 bg-cyan-400/10 font-bold text-cyan-300">{token.symbol?.slice(0, 1) || '$'}</span>
              <div className="min-w-0">
                <h2 className="truncate text-lg font-bold text-white">{token.name || token.symbol} <span className="text-sm font-normal text-violet-200/60">${token.symbol}</span></h2>
                <p className="truncate font-mono text-[10px] text-violet-200/45">{token.mint}</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="font-mono text-xl font-bold text-white">${formatPrice(latest?.close ?? token.price)}</p>
              <p className={`text-xs font-mono ${change === null ? 'text-violet-200/50' : change >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{change === null ? 'Awaiting candle' : `${change >= 0 ? '+' : ''}${change.toFixed(2)}% · selected candle`}</p>
            </div>
            <button onClick={onClose} className="rounded-lg border border-violet-300/20 px-3 py-2 text-sm text-violet-100/70 hover:border-rose-400/50 hover:text-rose-300" aria-label="Close chart">✕</button>
          </div>
        </header>

        <div className="grid grid-cols-2 gap-3 px-5 py-4 sm:grid-cols-4 sm:px-7">
          <div><p className="text-[10px] uppercase tracking-widest text-violet-200/45">Market price</p><p className="mt-1 font-mono text-sm text-white">${formatPrice(token.price)} USD</p></div>
          <div><p className="text-[10px] uppercase tracking-widest text-violet-200/45">Liquidity</p><p className="mt-1 font-mono text-sm text-white">{formatUsd(token.liquidity)}</p></div>
          <div><p className="text-[10px] uppercase tracking-widest text-violet-200/45">24h volume</p><p className="mt-1 font-mono text-sm text-white">{formatUsd(token.volume24h || 0)}</p></div>
          <div><p className="text-[10px] uppercase tracking-widest text-violet-200/45">Chart source</p><p className="mt-1 font-mono text-sm text-cyan-300">{data?.source || 'Waiting for data'}</p></div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 sm:px-7">
          <div className="flex flex-wrap gap-1.5">
            {TIMEFRAMES.map((value) => <button key={value} onClick={() => setTimeframe(value)} className={`rounded-md border px-3 py-1.5 font-mono text-xs transition-colors ${timeframe === value ? 'border-cyan-300/40 bg-cyan-300/10 text-cyan-200' : 'border-violet-300/15 text-violet-100/55 hover:border-violet-300/35'}`}>{value.toUpperCase()}</button>)}
          </div>
          <span className="flex items-center gap-2 text-[10px] font-mono text-violet-200/50"><i className={`h-1.5 w-1.5 rounded-full ${loading ? 'animate-pulse bg-amber-300' : 'bg-emerald-400'}`} />{loading ? 'UPDATING' : 'AUTO-REFRESH 60S'}</span>
        </div>

        <div className="mx-3 overflow-hidden rounded-xl border border-violet-300/10 bg-[#070711] sm:mx-7">
          <div ref={chartElement} className="h-[390px] w-full" />
          {error && <div className="border-t border-violet-300/10 px-5 py-4 text-sm text-amber-200/80">{error}</div>}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 text-[10px] text-violet-200/40 sm:px-7">
          <span>{data?.fallback ? 'OBSERVED PRICE SNAPSHOTS · NO HISTORICAL VOLUME' : data?.stale ? 'CACHED GECKOTERMINAL OHLCV · STALE' : data ? 'GECKOTERMINAL OHLCV · USD BASE PRICE' : 'CHART DATA NOT LOADED'}</span>
          <span>{data?.poolName || data?.poolAddress || 'Pool resolution pending'}</span>
          <span>{data?.updatedAt ? `Updated ${new Date(data.updatedAt).toLocaleTimeString()}` : 'No chart snapshot yet'}</span>
        </footer>
      </section>
    </div>
  );
}
