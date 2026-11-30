'use client';

import React from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { WalletIcon, AlertCircleIcon } from 'lucide-react';

export default function WalletTest() {
  const { connection } = useConnection();
  const { publicKey, connected, connecting, disconnect, select } = useWallet();

  console.log('[WalletTest] connection:', connection);
  console.log('[WalletTest] publicKey:', publicKey);
  console.log('[WalletTest] connected:', connected);
  console.log('[WalletTest] connecting:', connecting);

  return (
    <div className="bg-hive-bgCardHover/50 rounded-2xl border border-hive-border/50 p-4 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan/20 to-purple/20 flex items-center justify-center">
          <WalletIcon className="w-5 h-5 text-cyan" />
        </div>
        <div>
          <p className="font-semibold text-hive-text">Wallet Provider Test</p>
          <p className="text-hive-textDim text-xs font-mono">
            Context: {connected ? 'CONNECTED' : connecting ? 'CONNECTING' : 'DISCONNECTED'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 pt-2 border-t border-hive-border/50">
        <div className="bg-hive-bg/50 rounded-xl p-3">
          <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">Connection</p>
          <p className="text-lg font-bold font-mono text-gradient-cyan">{connection ? '✓' : '✗'}</p>
        </div>
        <div className="bg-hive-bg/50 rounded-xl p-3">
          <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">Public Key</p>
          <p className="text-sm font-bold font-mono text-gradient-cyan">{publicKey ? publicKey.toString().slice(0, 8) + '...' : '—'}</p>
        </div>
        <div className="bg-hive-bg/50 rounded-xl p-3">
          <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">Status</p>
          <p className="text-sm font-medium text-hive-text">{connected ? 'Connected' : 'Disconnected'}</p>
        </div>
      </div>

      {!connected && (
        <button
          onClick={() => console.log('Connect clicked')}
          className="w-full px-6 py-4 rounded-2xl border bg-gradient-to-r from-cyan/20 to-purple/20 border-cyan/30 hover:from-cyan/30 hover:to-purple/30 hover:border-cyan/50 text-hive-text font-semibold flex items-center justify-center gap-3"
        >
          <WalletIcon className="w-5 h-5 text-cyan" />
          <span>Test Connect</span>
        </button>
      )}
    </div>
  );
}