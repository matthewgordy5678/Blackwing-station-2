import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class Station2ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected Station 2 runtime error.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#070A10] text-[#E6ECF5] flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-xl border border-red-500/40 bg-[#0E1420] p-6 space-y-3">
            <h1 className="text-base font-bold text-red-400">Blackwing Station 2 Recovery Guard</h1>
            <p className="text-xs text-slate-300 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
            >
              Resume Station 2
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Manage service workers cleanly: unregister stale dev SWs in development,
// and auto-refresh active tabs when a newer deployed production SW activates.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          for (const reg of regs) {
            void reg.unregister().catch(() => {});
          }
        })
        .catch(() => {});
    });
  } else {
    let reloadedForSwUpdate = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloadedForSwUpdate) return;
      reloadedForSwUpdate = true;
      window.location.reload();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          for (const reg of regs) {
            void reg.update().catch(() => {});
          }
        })
        .catch(() => {});
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <Station2ErrorBoundary>
    <App />
  </Station2ErrorBoundary>,
);
