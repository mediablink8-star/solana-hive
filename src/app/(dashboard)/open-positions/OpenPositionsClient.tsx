'use client';

import React, { useState } from 'react';
import { usePortfolio } from '@/hooks/useApi';

export default function OpenPositionsClient() {
  const { positions, portfolioConfig, partialExit, error, refetch } = usePortfolio();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const balance = portfolioConfig?.balance ?? 0;
  const totalUnrealized = positions.reduce((sum, p) => sum + (p.unrealized_pnl || 0), 0);
  const format = (value: number, digits = 4) => value.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits });

  const exit = async (positionId: number, qty: number) => {
    setBusyId(positionId); setActionError(null); setNotice(null);
    try {
      const result = await partialExit(positionId, qty);
      setNotice(`Paper exit completed. ${result.remainingQty.toFixed(6)} tokens remain.`);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Paper exit failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 p-6 lg:p-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl">Open Positions</h1>
          <p className="text-hive-textDim mt-1">Live marked-to-market paper positions and controlled exits</p>
        </div>
        <button onClick={refetch} className="glass px-4 py-2 rounded-xl border border-hive-border/50 text-sm">Refresh</button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass rounded-2xl border border-hive-border/50 p-5"><p className="text-hive-textDim text-xs uppercase">Available paper SOL</p><p className="text-2xl font-mono font-bold text-gradient-cyan mt-1">{format(balance)} SOL</p></div>
        <div className="glass rounded-2xl border border-hive-border/50 p-5"><p className="text-hive-textDim text-xs uppercase">Open positions</p><p className="text-2xl font-mono font-bold text-hive-text mt-1">{positions.length}</p></div>
        <div className="glass rounded-2xl border border-hive-border/50 p-5"><p className="text-hive-textDim text-xs uppercase">Unrealized P&amp;L</p><p className={`text-2xl font-mono font-bold mt-1 ${totalUnrealized >= 0 ? 'text-green' : 'text-red'}`}>{totalUnrealized >= 0 ? '+' : ''}{format(totalUnrealized)} SOL</p></div>
      </div>

      {(error || actionError) && <div className="rounded-xl border border-red/30 bg-red/10 p-4 text-sm text-red">{actionError || error}</div>}
      {notice && <div className="rounded-xl border border-green/30 bg-green/10 p-4 text-sm text-green">{notice}</div>}

      {positions.length === 0 ? (
        <div className="glass rounded-2xl border border-hive-border/50 p-12 text-center">
          <h3 className="text-hive-text text-lg mb-2">No Open Positions</h3>
          <p className="text-hive-textDim">Run analysis and open a paper trade from Token Scanner. Your open positions will appear here.</p>
        </div>
      ) : (
        <div className="glass rounded-2xl border border-hive-border/50 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-hive-border/50 text-hive-textDim text-xs uppercase"><th className="p-4 text-left">Token</th><th className="p-4 text-right">Quantity</th><th className="p-4 text-right">Entry</th><th className="p-4 text-right">Mark</th><th className="p-4 text-right">Unrealized P&amp;L</th><th className="p-4 text-right">Actions</th></tr></thead>
              <tbody>
                {positions.map(position => {
                  const pnl = position.unrealized_pnl || 0;
                  return <tr key={position.id} className="border-b border-hive-border/30">
                    <td className="p-4"><div className="font-semibold text-hive-text">{position.symbol || 'Token'}</div><div className="text-xs text-hive-textDim font-mono">{position.mint.slice(0,6)}…{position.mint.slice(-6)}</div></td>
                    <td className="p-4 text-right font-mono text-hive-text">{position.qty.toFixed(6)}</td>
                    <td className="p-4 text-right font-mono text-hive-text">{position.entry_price.toPrecision(5)}</td>
                    <td className="p-4 text-right font-mono text-hive-text" >{(position.current_price || 0).toPrecision(5)} SOL</td>
                    <td className={`p-4 text-right font-mono font-semibold ${pnl >= 0 ? 'text-green' : 'text-red'}`}>{pnl >= 0 ? '+' : ''}{format(pnl)} SOL <div className="text-xs opacity-70">{(position.unrealized_pnl_pct || 0).toFixed(2)}%</div></td>
                    <td className="p-4"><div className="flex justify-end gap-2 flex-wrap">
                      <button disabled={busyId === position.id} onClick={() => exit(position.id, position.qty*0.25)} className="px-3 py-2 rounded-lg border border-hive-border/60 text-xs text-hive-text disabled:opacity-50">25%</button>
                      <button disabled={busyId === position.id} onClick={() => exit(position.id, position.qty*0.5)} className="px-3 py-2 rounded-lg border border-hive-border/60 text-xs text-hive-text disabled:opacity-50">50%</button>
                      <button disabled={busyId === position.id} onClick={() => exit(position.id, position.qty)} className="px-3 py-2 rounded-lg bg-gradient-to-r from-cyan to-purple text-xs text-hive-bg font-semibold disabled:opacity-50">{busyId === position.id ? 'Exiting…' : 'Close'}</button>
                    </div></td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <p className="text-xs text-hive-textDim">All orders are simulated. Market value uses the latest available scanner price; it is not an executable quote.</p>
    </div>
  );
}
