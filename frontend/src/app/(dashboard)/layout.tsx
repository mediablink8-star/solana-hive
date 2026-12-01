'use client';

import React from 'react';
import { DataProvider } from '@/components/DataProvider';
import { MainLayout } from '@/components/Layout/MainLayout';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import SolanaWalletProvider from '@/components/Wallet/WalletProvider';

// Keep the advanced JARVIS dashboard shell while retaining the live Phantom
// wallet context. DataProvider continues to own polling and WebSocket startup.
export const dynamic = 'force-dynamic';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SolanaWalletProvider>
      <ErrorBoundary
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-hive-bg">
            <div className="text-center">
              <p className="text-hive-textMuted">
                Something went wrong.
                <button
                  onClick={() => window.location.reload()}
                  className="ml-2 text-cyan underline"
                >
                  Reload
                </button>
              </p>
            </div>
          </div>
        }
      >
        <DataProvider>
          <MainLayout>{children}</MainLayout>
        </DataProvider>
      </ErrorBoundary>
    </SolanaWalletProvider>
  );
}
