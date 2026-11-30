'use client';

import React from 'react';
import { AtmosphereProvider } from '@/components/Atmosphere/AtmosphereBackground';

interface MainLayoutProps {
  children: React.ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  return (
    <AtmosphereProvider>
      <div className="min-h-screen bg-transparent px-3 py-4 sm:px-5 sm:py-6 lg:px-8 lg:py-8">
        <main className="mx-auto w-full max-w-[1680px] min-w-0">
          <div className="min-w-0 space-y-5 lg:space-y-6">
            {children}
          </div>
        </main>
      </div>
    </AtmosphereProvider>
  );
}
