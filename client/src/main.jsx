import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import './styles.css';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  let registration;
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
    .then((result) => {
      registration = result;
      if (result.waiting && navigator.serviceWorker.controller) window.dispatchEvent(new Event('vci:pwa-update'));
      result.addEventListener('updatefound', () => {
        const worker = result.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            window.dispatchEvent(new Event('vci:pwa-update'));
          }
        });
      });
    })
    .catch((error) => {
      console.error('PWA service worker registration failed', { errorCode: error.name || 'unknown' });
    });
  window.setInterval(() => {
    registration?.update().catch((error) => {
      console.error('PWA update check failed', { errorCode: error.name || 'unknown' });
    });
  }, 60 * 60 * 1000);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    window.dispatchEvent(new Event('vci:pwa-controller-changed'));
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
