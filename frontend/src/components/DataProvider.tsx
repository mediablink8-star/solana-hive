'use client';

import React, { useEffect } from 'react';
import { useTokens, useAgents, useDecisions, usePortfolio, useValidation, useWebSocket, usePerformance, useAnalysisCycle } from '@/hooks/useApi';

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { refetch: refetchTokens } = useTokens();
  const { refetch: refetchAgents } = useAgents();
  const { refetch: refetchDecisions } = useDecisions();
  const { refetch: refetchPortfolio } = usePortfolio();
  const { fetchStatus, fetchReport } = useValidation();
  const { connect } = useWebSocket();
  const { runAnalysis } = useAnalysisCycle();

  // Initialize data fetching on mount
  useEffect(() => {
    refetchTokens();
    refetchAgents();
    refetchDecisions();
    refetchPortfolio();
    connect();
    fetchStatus();
    fetchReport();
  }, [refetchTokens, refetchAgents, refetchDecisions, refetchPortfolio, connect, fetchStatus, fetchReport]);

  // Set up polling intervals
  useEffect(() => {
    const tokensInterval = setInterval(refetchTokens, 30000);
    const agentsInterval = setInterval(refetchAgents, 10000);
    const decisionsInterval = setInterval(refetchDecisions, 5000);
    const portfolioInterval = setInterval(refetchPortfolio, 5000);
    const validationInterval = setInterval(() => {
      fetchStatus();
      fetchReport();
    }, 30000);

    return () => {
      clearInterval(tokensInterval);
      clearInterval(agentsInterval);
      clearInterval(decisionsInterval);
      clearInterval(portfolioInterval);
      clearInterval(validationInterval);
    };
  }, [refetchTokens, refetchAgents, refetchDecisions, refetchPortfolio, fetchStatus, fetchReport]);

  return <>{children}</>;
}