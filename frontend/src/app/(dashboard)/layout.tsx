'use client';

import { MainLayout } from '@/components/Layout/MainLayout';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useWebSocket } from '@/hooks/useApi';

// Global error handler to catch useEffect errors
if (typeof window !== 'undefined') {
  const originalError = window.onerror;
  window.onerror = (message, source, lineno, colno, error) => {
    console.error('Global error:', message, error);
    if (originalError) return originalError(message, source, lineno, colno, error);
    return false;
  };
  
  window.addEventListener('unhandledrejection', (event) => {
    console.error('Unhandled rejection:', event.reason);
  });
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Keep one shared socket connection for the entire dashboard.
  useWebSocket();

  return (
    <ErrorBoundary>
      <MainLayout>{children}</MainLayout>
    </ErrorBoundary>
  );
}