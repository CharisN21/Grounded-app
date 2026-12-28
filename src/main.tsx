import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { LockGate } from './features/LockGate';
import { registerSW } from 'virtual:pwa-register';
import { mode } from './lib/db';
import { seedDemo } from './lib/demo';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LockGate>
      <App />
    </LockGate>
  </StrictMode>,
);

// Offline support: the service worker caches the app shell after first load.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  registerSW({ immediate: true });
}

// Ask the browser not to evict our IndexedDB under storage pressure (best effort).
if (navigator.storage?.persist) {
  navigator.storage.persisted().then((p) => {
    if (!p) void navigator.storage.persist();
  });
}

// First visit to demo mode: fill the separate demo database with sample entries.
if (mode === 'demo' && localStorage.getItem('grounded:seed-demo') === '1') {
  localStorage.removeItem('grounded:seed-demo');
  void seedDemo();
}
