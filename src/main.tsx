import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { useHover } from './state/hover';
import { useZoom } from './state/zoom';
import { useAppStore } from './state/store';
import { ThemeProvider } from './theme/ThemeProvider';

// Dev only: lets a debugging session (or a headless check) read and drive the app state.
if (import.meta.env.DEV) {
  Object.assign(window, { __app: { store: useAppStore, hover: useHover, zoom: useZoom } });
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
);
