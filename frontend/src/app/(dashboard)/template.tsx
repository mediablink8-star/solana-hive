'use client';

import React from 'react';
import { usePathname } from 'next/navigation';

/** Re-mount the route surface on navigation so page-entry motion is deterministic. */
export default function DashboardTemplate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="hive-route-transition" key={pathname}>
      {children}
    </div>
  );
}
