'use client';

import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div className="min-h-screen flex items-center justify-center bg-hive-bg p-8">
          <div className="text-center max-w-md">
            <div className="w-16 h-16 mx-auto mb-4 text-red">
              <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" className="w-full h-full">
                <circle cx="12" cy="12" r="10" strokeWidth="2" />
                <path d="M12 8v4M12 16h.01" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </div>
            <h2 className="text-hive-text text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-hive-textDim mb-6">A rendering error occurred. The development team has been notified.</p>
            <button
              onClick={() => window.location.reload()}
              className="bg-gradient-to-r from-cyan to-purple text-hive-bg px-6 py-3 rounded-xl font-medium hover:opacity-90 transition-opacity"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export function ThreeErrorBoundary({ children }: { children: React.ReactNode }) {
  return (
    <ErrorBoundary
      fallback={
        <div className="w-full h-full glass flex items-center justify-center">
          <div className="text-center">
            <div className="w-16 h-16 border-3 border-red/30 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-hive-textMuted font-mono text-sm">Hive Network failed to load</p>
            <p className="text-hive-textDim text-xs mt-1">WebGL context unavailable or Three.js error</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 bg-gradient-to-r from-red to-orange text-hive-bg px-4 py-2 rounded-lg font-medium text-sm hover:opacity-90 transition-opacity"
            >
              Reload to Retry
            </button>
          </div>
        </div>
      }
    >
      {children}
    </ErrorBoundary>
  );
}