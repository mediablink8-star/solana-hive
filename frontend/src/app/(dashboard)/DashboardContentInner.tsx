'use client';

import React from 'react';
import { MainLayout } from '@/components/Layout/MainLayout';

export function DashboardContentInner({ children }: { children: React.ReactNode }) {
  return (
    <MainLayout>
      {children}
    </MainLayout>
  );
}