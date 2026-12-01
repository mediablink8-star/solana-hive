'use client';

import React, { useMemo } from 'react';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { PhantomWalletAdapter } from '@solana/wallet-adapter-phantom';
import { clusterApiUrl } from '@solana/web3.js';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import '@solana/wallet-adapter-react-ui/styles.css';

const network = clusterApiUrl('mainnet-beta');

// The current Solana wallet-adapter dependency tree can expose React 19
// component return types through its optional React Native peer dependencies,
// while this Next.js app is intentionally on React 18. Keep the provider's
// runtime behavior unchanged and bridge that incompatible declaration here.
const CompatibleConnectionProvider =
  ConnectionProvider as unknown as React.ComponentType<
    React.PropsWithChildren<{ endpoint: string }>
  >;

export default function SolanaWalletProvider({ children }: { children: React.ReactNode }) {
  const wallets = useMemo(() => [new PhantomWalletAdapter()], []);

  return (
    <CompatibleConnectionProvider endpoint={network}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </CompatibleConnectionProvider>
  );
}