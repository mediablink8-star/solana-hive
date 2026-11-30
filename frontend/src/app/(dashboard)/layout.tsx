'use client';

import { DashboardContent } from './DashboardContent';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import SolanaWalletProvider from '@/components/Wallet/WalletProvider';

// Force dynamic rendering to avoid static generation issues with Three.js
export const dynamic = 'force-dynamic';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SolanaWalletProvider>
      <ErrorBoundary fallback={<div className="min-h-screen flex items-center justify-center bg-hive-bg"><div className="text-center"><p className="text-hive-textMuted">Something went wrong. <button onClick={() => window.location.reload()} className="ml-2 text-cyan underline">Reload</button></p></div></div>}>
        <DashboardContent>{children}</DashboardContent>
      </ErrorBoundary>
    </SolanaWalletProvider>
  );
}