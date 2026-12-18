import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/jetbrains-mono';
import '../styles.css';
import { ErrorBoundary } from './ErrorBoundary';
import { Provedores } from './provedores';
import { Rotas } from './rotas';

const raiz = document.getElementById('raiz');
if (!raiz) throw new Error('Elemento #raiz não encontrado');

createRoot(raiz).render(
  <StrictMode>
    <ErrorBoundary>
      <Provedores>
        <Rotas />
      </Provedores>
    </ErrorBoundary>
  </StrictMode>,
);
