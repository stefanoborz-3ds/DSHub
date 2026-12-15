import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { config } from './config';
import './index.css';
import './lib/install';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Service Worker: installazione come app (PWA), guscio offline e notifiche push.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${config.basePath}sw.js`, { scope: config.basePath }).catch((err) => {
      console.warn('Registrazione del Service Worker non riuscita', err);
    });
  });
}
