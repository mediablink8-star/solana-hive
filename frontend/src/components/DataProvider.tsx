'use client';

import React, { useEffect } from 'react';
import { useTokens, useAgents, useDecisions, usePortfolio, useValidation, useWebSocket } from '@/hooks/useApi';

export function DataProvider({ children }: { children: React.ReactNode }) {
  useTokens();
  useAgents();
  useDecisions();
  usePortfolio();
  useWebSocket();

  const { fetchStatus, fetchReport } = useValidation();

  useEffect(() => {
    void fetchStatus();
    void fetchReport();
  }, [fetchStatus, fetchReport]);

  return <>{children}</>;
}
