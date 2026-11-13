import '@fontsource-variable/fraunces';
import '@fontsource-variable/nunito';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './panels.css';

const root = document.getElementById('root')!;

window.addEventListener('error', (e) => console.error('[Quietwick] error:', e.message));
window.addEventListener('unhandledrejection', (e) => console.error('[Quietwick] unhandled:', e.reason));

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
