'use client';

import React, { useEffect } from 'react';
import { useValidation } from '@/hooks/useApi';

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { fetchStatus, fetchReport } = useValidation();

  useEffect(() => {
    void fetchStatus();
    void fetchReport();
  }, [fetchStatus, fetchReport]);

  return <>{children}</>;
}
