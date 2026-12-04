'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { api, type ScannerStatus } from '@/lib/api';
import type { PortfolioReconciliation, Uptime, ValidationReport, ValidationStatus } from '@/types';

interface Health { status: string; time: string }

export default function ValidationProgressClient() {
  const [health, setHealth] = useState<Health | null>(null);
  const [scanner, setScanner] = useState<ScannerStatus | null>(null);
  const [status, setStatus] = useState<ValidationStatus | null>(null);
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [reconciliation, setReconciliation] = useState<PortfolioReconciliation | null>(null);
  const [uptime, setUptime] = useState<Uptime | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    const tasks = await Promise.allSettled([
      api.health(),
      api.getScannerStatus(),
      api.getValidationStatus(),
      api.getValidationReport(),
      api.getPortfolioReconciliation(),
      api.getUptime(),
    ]);
    const nextErrors: string[] = [];
    const setters = [
      (value: Health) => setHealth(value),
      (value: ScannerStatus) => setScanner(value),
      (value: ValidationStatus) => setStatus(value),
      (value: ValidationReport) => setReport(value),
      (value: PortfolioReconciliation) => setReconciliation(value),
      (value: Uptime) => setUptime(value),
    ];
    const labels = ['Backend health', 'Scanner status', 'Validation status', 'Validation report', 'Portfolio reconciliation', 'Uptime'];
    tasks.forEach((result, index) => {
      if (result.status === 'fulfilled') setters[index](result.value as never);
      else nextErrors.push(`${labels[index]}: ${result.reason instanceof Error ? result.reason.message : 'request failed'}`);
    });
    setErrors(nextErrors);
    setLastUpdated(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
    if (!autoRefresh) return;
    const interval = setInterval(() => void refresh(), 15000);
    return () => clearInterval(interval);
  }, [refresh, autoRefresh]);

  const duration = (ms: number) => {
    const seconds = Math.floor(ms / 1000);
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return days ? `${days}d ${hours}h ${minutes}m` : hours ? `${hours}h ${minutes}m` : `${minutes}m ${seconds % 60}s`;
  };

  const scannerLabel = scanner?.status === 'healthy' ? 'HEALTHY' : scanner?.status === 'scanning' ? 'SCANNING' : scanner?.status === 'error' ? 'ERROR' : 'WAITING';

  return (
    <div className="hive-validation-page space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl">System Validation</h1>
          <p className="mt-1 text-hive-textDim">Live backend checks and persisted trading records — no synthetic milestones</p>
        </div>
        <div className="flex flex-wrap items-center gap-3"><span className="text-[10px] font-mono text-hive-textDim">{lastUpdated ? `UPDATED ${lastUpdated.toLocaleTimeString()}` : 'WAITING FOR DATA'}</span><button type="button" onClick={async () => { setRefreshing(true); try { await refresh(); } finally { setRefreshing(false); } }} disabled={refreshing} className="rounded-lg border border-hive-border/50 px-3 py-2 text-sm text-hive-text disabled:opacity-50">{refreshing ? 'Refreshing…' : 'Refresh checks'}</button><label className="flex items-center gap-2 text-sm text-hive-textDim"><input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} /> Auto-refresh · 15s</label></div>
      </header>

      {errors.length > 0 && <div className="rounded-xl border border-red/30 p-4 text-sm text-red space-y-1">{errors.map((error) => <p key={error}>{error}</p>)}</div>}

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="glass rounded-2xl border border-hive-border/50 p-5"><p className="text-xs font-mono uppercase text-hive-textDim">Backend API</p><b className="mt-2 block text-xl font-mono">{health?.status?.toUpperCase() || (loading ? 'CHECKING' : 'UNKNOWN')}</b><p className="mt-1 text-xs text-hive-textDim">{health?.time ? new Date(health.time).toLocaleString() : 'No health response'}</p></div>
        <div className="glass rounded-2xl border border-hive-border/50 p-5"><p className="text-xs font-mono uppercase text-hive-textDim">Market scanner</p><b className="mt-2 block text-xl font-mono">{scannerLabel}</b><p className="mt-1 text-xs text-hive-textDim">{scanner?.lastSuccessAt ? `Last success ${new Date(scanner.lastSuccessAt).toLocaleTimeString()} · ${scanner.source || 'unknown source'}` : scanner?.lastError || 'No successful scan recorded yet'}</p></div>
        <div className="glass rounded-2xl border border-hive-border/50 p-5"><p className="text-xs font-mono uppercase text-hive-textDim">Experiment elapsed</p><b className="mt-2 block text-xl font-mono">{uptime ? duration(uptime.uptimeMs) : '—'}</b><p className="mt-1 text-xs text-hive-textDim">{uptime?.start ? `Experiment start ${new Date(uptime.start).toLocaleString()}` : 'No uptime response'}</p></div>
        <div className="glass rounded-2xl border border-hive-border/50 p-5"><p className="text-xs font-mono uppercase text-hive-textDim">Ledger reconciliation</p><b className="mt-2 block text-xl font-mono">{reconciliation ? reconciliation.reconciled ? 'BALANCED' : 'MISMATCH' : '—'}</b><p className="mt-1 text-xs text-hive-textDim">{reconciliation ? `${reconciliation.ledger.length} ledger entries` : 'No reconciliation response'}</p></div>
      </section>

      <section className="glass rounded-2xl border border-hive-border/50 overflow-hidden">
        <div className="p-5 border-b border-hive-border/50 flex items-center justify-between"><h2 className="font-semibold text-hive-text">Scanner telemetry</h2><span className="text-xs font-mono text-hive-textDim">{scanner?.scanned ?? 0} assets last returned</span></div>
        <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-5">
          <div><p className="text-xs text-hive-textDim">Current state</p><b className="font-mono">{scannerLabel}</b></div>
          <div><p className="text-xs text-hive-textDim">Last attempt</p><b className="font-mono text-sm">{scanner?.lastStartedAt ? new Date(scanner.lastStartedAt).toLocaleString() : '—'}</b></div>
          <div><p className="text-xs text-hive-textDim">Last successful source</p><b className="font-mono text-sm">{scanner?.source || '—'}</b></div>
        </div>
        {scanner?.lastError && <p className="px-5 pb-5 text-sm text-red">Latest scanner error: {scanner.lastError}</p>}
      </section>

      <section className="glass rounded-2xl border border-hive-border/50 overflow-hidden">
        <div className="p-5 border-b border-hive-border/50"><h2 className="font-semibold text-hive-text">Recorded backend state</h2></div>
        <div className="p-5 grid grid-cols-2 md:grid-cols-4 gap-5">
          <div><p className="text-xs text-hive-textDim">Tokens currently stored</p><b className="text-2xl font-mono">{status?.tokens ?? '—'}</b></div>
          <div><p className="text-xs text-hive-textDim">Recorded decisions</p><b className="text-2xl font-mono">{report?.decisions ?? '—'}</b></div>
          <div><p className="text-xs text-hive-textDim">Positions recorded</p><b className="text-2xl font-mono">{report?.positions ?? '—'}</b></div>
          <div><p className="text-xs text-hive-textDim">Report timestamp</p><b className="text-sm font-mono">{report?.generatedAt ? new Date(report.generatedAt).toLocaleTimeString() : '—'}</b></div>
        </div>
        <div className="px-5 pb-5 text-xs text-hive-textDim">
          Execution is paper-only. This backend does not expose a live on-chain execution service. No WebSocket, external OpenBot process, database health, or storage durability is claimed by this page.
        </div>
      </section>
    </div>
  );
}
