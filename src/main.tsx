import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/apps.css';
import './styles/dark.css';
import { App } from './app/App';
import { handleAuthCallbackPage } from './features/spotify/spotify';
import { isCapacitor, isTauri } from './services/platform';

// Offline support (service worker) is for the browser version only. The Android and desktop apps
// already have their files on the device; an old service worker there is removed so updates show.
if ('serviceWorker' in navigator) {
  if (isCapacitor() || isTauri()) {
    void navigator.serviceWorker.getRegistrations().then(async (regs) => {
      if (!regs.length) return;
      await Promise.all(regs.map((r) => r.unregister()));
      if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
      location.reload();
    });
  } else if (import.meta.env.PROD) {
    window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js').catch(() => undefined); });
  }
}

// The Spotify sign-in popup returns to /callback: hand the result to the main window, don't boot.
if (!handleAuthCallbackPage()) {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
