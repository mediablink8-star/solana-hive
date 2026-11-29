'use client';

import React from 'react';
import { AtmosphereProvider } from '@/components/Atmosphere/AtmosphereBackground';

interface MainLayoutProps {
  children: React.ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  return (
    <AtmosphereProvider>
      <div className="min-h-screen bg-transparent p-6 lg:p-8">
        <main className="max-w-full mx-auto">
          <div className="space-y-6 lg:space-y-8">
            {children}
          </div>
        </main>
      </div>
    </AtmosphereProvider>
  );
}