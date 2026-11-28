'use client';

import { MainLayout } from '@/components/Layout/MainLayout';
import { DataProvider } from '@/components/DataProvider';

// Force dynamic rendering to avoid static generation issues with Three.js
export const dynamic = 'force-dynamic';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <DataProvider>
      <MainLayout>{children}</MainLayout>
    </DataProvider>
  );
}