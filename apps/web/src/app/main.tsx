import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { instalarRelatoDeErros, relatarErro } from '../lib/relatar-erro';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/jetbrains-mono';
import '../styles.css';
import { ErrorBoundary } from './ErrorBoundary';
import { Provedores } from './provedores';
import { Rotas } from './rotas';

instalarRelatoDeErros();

const raiz = document.getElementById('raiz');
if (!raiz) throw new Error('Elemento #raiz não encontrado');

createRoot(raiz).render(
  <StrictMode>
    <ErrorBoundary
      aoCapturar={(erro, info) =>
        relatarErro({
          origem: 'renderizacao',
          mensagem: erro.message,
          pilha: `${erro.stack ?? ''}\n${info.componentStack ?? ''}`.trim(),
        })
      }
    >
      <Provedores>
        <Rotas />
      </Provedores>
    </ErrorBoundary>
  </StrictMode>,
);
