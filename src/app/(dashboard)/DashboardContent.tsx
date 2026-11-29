'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { DataProvider } from '@/components/DataProvider';
import { MainLayout } from '@/components/Layout/MainLayout';

// Dynamically load the dashboard content with ssr: false to break circular deps
const DashboardContentInner = dynamic(
  () => import('./DashboardContentInner').then(mod => mod.DashboardContentInner),
  {
    ssr: false,
    loading: () => (
      <MainLayout>
        <div className="min-h-screen flex items-center justify-center">
          <div className="text-center">
            <div className="w-16 h-16 border-3 border-cyan/30 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-hive-textMuted font-mono text-sm">Loading SOLANA HIVE...</p>
          </div>
        </div>
      </MainLayout>
    ),
  }
);

export function DashboardContent({ children }: { children: React.ReactNode }) {
  return (
    <DataProvider>
      <DashboardContentInner>{children}</DashboardContentInner>
    </DataProvider>
  );
}