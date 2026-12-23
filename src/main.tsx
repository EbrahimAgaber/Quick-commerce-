import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import { initVersionWatcher } from './utils/versionWatcher.ts';
import { initCapacitorApp, isNativePlatform } from './utils/capacitor.ts';
import { initPwaManager } from './utils/pwaManager.ts';
import './index.css';

// Global Google Maps Platform quota and authFailure listener
if (typeof window !== 'undefined') {
  (window as any).gm_authFailure = () => {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  };
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    origError.apply(console, args);
    const msg = args.map((a) => String(a)).join(' ');
    if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  };
}

// Initialize automatic deployment update watcher, chunk self-healing, and PWA lifecycle (web only)
if (!isNativePlatform()) {
  initVersionWatcher();
  initPwaManager();
}

// Initialize native Capacitor plugins when running inside Android/iOS shell
void initCapacitorApp();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
