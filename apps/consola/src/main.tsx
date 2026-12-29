import '@boticapro/ui/tokens.css';
import '@fontsource-variable/plus-jakarta-sans';
import '@boticapro/ui/estilos.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
