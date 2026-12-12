import React from 'react';
import ReactDOM from 'react-dom/client';
import './tokens.css';
import './styles.css';
import { initTheme } from './lib/theme';
import { installGlobalErrorHandlers } from './logger';
import { App } from './App';

initTheme();
installGlobalErrorHandlers();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Non-fatal in restricted browser contexts
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
