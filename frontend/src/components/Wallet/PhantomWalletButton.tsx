'use client';

import React, { useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { WalletIcon, XIcon, CircleDollarSignIcon, ActivityIcon } from 'lucide-react';
import { clsx } from 'clsx';

export default function PhantomWalletButton() {
  const { connection } = useConnection();
  const { publicKey, connected, connecting, disconnect, select, sendTransaction, signMessage } = useWallet();
  const [showAddress, setShowAddress] = useState(false);

  const handleConnect = () => {
    select('Phantom' as any);
  };

  const handleDisconnect = () => {
    disconnect();
    setShowAddress(false);
  };

  const copyAddress = () => {
    if (publicKey) {
      navigator.clipboard.writeText(publicKey.toString());
    }
  };

  const shortAddress = publicKey ? `${publicKey.toString().slice(0, 4)}...${publicKey.toString().slice(-4)}` : '';

  return (
    <div className="space-y-3">
      {connected && publicKey ? (
        <div className="bg-hive-bgCardHover/50 rounded-2xl border border-hive-border/50 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple/20 to-pink/20 flex items-center justify-center">
                <WalletIcon className="w-5 h-5 text-purple" />
              </div>
              <div>
                <p className="font-semibold text-hive-text">Phantom Connected</p>
                <p className="text-hive-textDim text-xs font-mono">
                  {showAddress ? publicKey.toString() : shortAddress}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowAddress(!showAddress)}
                className="px-3 py-1.5 text-xs font-mono bg-hive-bg/50 rounded-lg border border-hive-border/50 hover:border-cyan/30 transition-colors"
              >
                {showAddress ? 'Hide' : 'Show'}
              </button>
              <button
                onClick={copyAddress}
                className="px-3 py-1.5 text-xs font-mono bg-hive-bg/50 rounded-lg border border-hive-border/50 hover:border-cyan/30 transition-colors"
                title="Copy address"
              >
                <CircleDollarSignIcon className="w-4 h-4" />
              </button>
              <button
                onClick={handleDisconnect}
                className="px-3 py-1.5 text-xs font-mono bg-hive-bg/50 rounded-lg border border-red/30 text-red hover:bg-red/10 transition-colors"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-hive-border/50">
            <div className="bg-hive-bg/50 rounded-xl p-3">
              <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">Balance</p>
              <p className="text-lg font-bold font-mono text-gradient-cyan">— SOL</p>
              <p className="text-hive-textDim text-xs mt-1">Click to refresh</p>
            </div>
            <div className="bg-hive-bg/50 rounded-xl p-3">
              <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">Network</p>
              <p className="text-sm font-medium text-hive-text">Mainnet Beta</p>
              <p className="text-hive-textDim text-xs mt-1">Solana</p>
            </div>
          </div>
        </div>
      ) : (
        <button
          onClick={handleConnect}
          disabled={connecting}
          className={clsx(
            'w-full px-6 py-4 rounded-2xl border transition-all duration-300 flex items-center justify-center gap-3',
            connecting
              ? 'bg-hive-bg/50 border-purple/30 cursor-wait'
              : 'bg-gradient-to-r from-purple/20 to-pink/20 border-purple/30 hover:from-purple/30 hover:to-pink/30 hover:border-purple/50 text-hive-text font-semibold'
          )}
        >
          {connecting ? (
            <>
              <div className="w-5 h-5 border-2 border-purple/50 border-t-transparent rounded-full animate-spin" />
              <span>Connecting...</span>
            </>
          ) : (
            <>
              <WalletIcon className="w-5 h-5 text-purple" />
              <span>Connect Phantom Wallet</span>
              <ActivityIcon className="w-5 h-5 text-purple/70" />
            </>
          )}
        </button>
      )}

      <div className="text-center">
        <p className="text-hive-textDim text-xs">
          This connects your Phantom wallet for live trading.
          Paper trading remains the default mode.
        </p>
      </div>
    </div>
  );
}