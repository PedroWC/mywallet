# Routes — Extrato (React Router 7, config-based)

| Caminho | Componente | Layout | Resumo |
|---|---|---|---|
| `/entrar` | `features/auth/PaginaEntrar.tsx` | nenhum (pública) | Login e-mail/senha (S-01) |
| `/` | redireciona para `/mes` | AppShell | — |
| `/mes` | `features/mes/PaginaMes.tsx` | AppShell | **Tela inicial (S-04)**: navegação de mês, cartão de saldo (receitas, despesas, gasto/dia, projeção), comparação com mês anterior, aviso de fixos, pendentes, reserva, 50/30/20 opcional, totais por cartão/responsável/categoria, exportar CSV |
| `/lancamentos` | `features/lancamentos/PaginaLancamentos.tsx` | AppShell | Lista filtrável de lançamentos com total (S-06) |
| `/lancamentos/:id` | `features/lancamentos/PaginaDetalheLancamento.tsx` | AppShell | Editar/duplicar/excluir (S-07) |
| `/faturas` | `features/faturas/PaginaFaturas.tsx` | AppShell | Faturas por cartão e mês (S-10) |
| `/faturas/:id` | `features/faturas/PaginaConferencia.tsx` | AppShell | Conferência da fatura (S-12) |
| `/mais` | `features/mais/PaginaMais.tsx` | AppShell | Menu secundário (S-14) |
| `/mais/reserva` | `features/reserva/PaginaReserva.tsx` | AppShell | Reserva (S-17) |
| `/mais/anual` | `features/anual/PaginaAnual.tsx` | AppShell | Relatório anual (S-18) |
| `/mais/fixos`, `/mais/parcelas`, `/mais/a-receber`, `/mais/cadastros`, `/mais/configuracoes`, `/mais/admin/*` | ver rotas.tsx | AppShell | Telas secundárias |

Folha "Novo lançamento" (S-05): `features/lancamentos/FolhaLancamento.tsx`, aberta pelo "+" da barra inferior.

### `apps/web/src/app/rotas.tsx`

```tsx
import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { RotaAdmin, RotaProtegida, RotaPublica } from '../features/auth/guardas';
import { PaginaAceitarConvite } from '../features/auth/PaginaAceitarConvite';
import { PaginaEntrar } from '../features/auth/PaginaEntrar';
import { PaginaEsqueciSenha } from '../features/auth/PaginaEsqueciSenha';
import { PaginaRedefinirSenha } from '../features/auth/PaginaRedefinirSenha';
import { PaginaConfiguracoes } from '../features/configuracoes/PaginaConfiguracoes';
import { PaginaFaturas } from '../features/faturas/PaginaFaturas';
import { PaginaLancamentos } from '../features/lancamentos/PaginaLancamentos';
import { PaginaMais } from '../features/mais/PaginaMais';
import { PaginaMes } from '../features/mes/PaginaMes';
import { textos } from '../lib/textos';
import { useTituloDaRota } from '../lib/useTitulo';
import { AppShell } from './layout/AppShell';

const PaginaAdmin = lazy(() =>
  import('../features/admin/PaginaAdmin').then((m) => ({ default: m.PaginaAdmin })),
);
const PaginaUsuarios = lazy(() =>
  import('../features/admin/PaginaUsuarios').then((m) => ({ default: m.PaginaUsuarios })),
);
const PaginaConvites = lazy(() =>
  import('../features/admin/PaginaConvites').then((m) => ({ default: m.PaginaConvites })),
);
const PaginaAuditoria = lazy(() =>
  import('../features/admin/PaginaAuditoria').then((m) => ({ default: m.PaginaAuditoria })),
);

const PaginaDetalheLancamento = lazy(() =>
  import('../features/lancamentos/PaginaDetalheLancamento').then((m) => ({
    default: m.PaginaDetalheLancamento,
  })),
);

const PaginaPendentes = lazy(() =>
  import('../features/lancamentos/PaginaPendentes').then((m) => ({ default: m.PaginaPendentes })),
);

const PaginaCadastros = lazy(() =>
  import('../features/cadastros/PaginaCadastros').then((m) => ({ default: m.PaginaCadastros })),
);

const PaginaFixos = lazy(() =>
  import('../features/fixos/PaginaFixos').then((m) => ({ default: m.PaginaFixos })),
);

const PaginaParcelas = lazy(() =>
  import('../features/parcelas/PaginaParcelas').then((m) => ({ default: m.PaginaParcelas })),
);

const PaginaImportarPlanilha = lazy(() =>
  import('../features/importacao/PaginaImportarPlanilha').then((m) => ({
    default: m.PaginaImportarPlanilha,
  })),
);

const PaginaImportarFatura = lazy(() =>
  import('../features/faturas/PaginaImportarFatura').then((m) => ({
    default: m.PaginaImportarFatura,
  })),
);

const PaginaConferencia = lazy(() =>
  import('../features/faturas/PaginaConferencia').then((m) => ({ default: m.PaginaConferencia })),
);

const PaginaItemFatura = lazy(() =>
  import('../features/faturas/PaginaItemFatura').then((m) => ({ default: m.PaginaItemFatura })),
);

const PaginaAReceber = lazy(() =>
  import('../features/a-receber/PaginaAReceber').then((m) => ({ default: m.PaginaAReceber })),
);

const PaginaResponsavelAReceber = lazy(() =>
  import('../features/a-receber/PaginaResponsavelAReceber').then((m) => ({
    default: m.PaginaResponsavelAReceber,
  })),
);

const PaginaReserva = lazy(() =>
  import('../features/reserva/PaginaReserva').then((m) => ({ default: m.PaginaReserva })),
);

const PaginaAnual = lazy(() =>
  import('../features/anual/PaginaAnual').then((m) => ({ default: m.PaginaAnual })),
);

function Admin({ children }: { children: React.ReactNode }) {
  return (
    <RotaAdmin>
      <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>{children}</Suspense>
    </RotaAdmin>
  );
}

export function Rotas() {
  useTituloDaRota();
  return (
    <Routes>
      <Route
        path="entrar"
        element={
          <RotaPublica>
            <PaginaEntrar />
          </RotaPublica>
        }
      />
      <Route
        path="esqueci-senha"
        element={
          <RotaPublica>
            <PaginaEsqueciSenha />
          </RotaPublica>
        }
      />
      <Route path="redefinir-senha/:token" element={<PaginaRedefinirSenha />} />
      <Route path="convite/:token" element={<PaginaAceitarConvite />} />
      <Route
        element={
          <RotaProtegida>
            <AppShell />
          </RotaProtegida>
        }
      >
        <Route index element={<Navigate to="/mes" replace />} />
        <Route path="mes" element={<PaginaMes />} />
        <Route path="lancamentos" element={<PaginaLancamentos />} />
        <Route
          path="lancamentos/pendentes"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaPendentes />
            </Suspense>
          }
        />
        <Route
          path="lancamentos/:id"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaDetalheLancamento />
            </Suspense>
          }
        />
        <Route path="faturas" element={<PaginaFaturas />} />
        <Route
          path="faturas/importar"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaImportarFatura />
            </Suspense>
          }
        />
        <Route
          path="faturas/:id"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaConferencia />
            </Suspense>
          }
        />
        <Route
          path="faturas/:id/itens/:itemId"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaItemFatura />
            </Suspense>
          }
        />
        <Route path="mais" element={<PaginaMais />} />
        <Route
          path="mais/cadastros"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaCadastros />
            </Suspense>
          }
        />
        <Route
          path="mais/fixos"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaFixos />
            </Suspense>
          }
        />
        <Route
          path="mais/parcelas"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaParcelas />
            </Suspense>
          }
        />
        <Route
          path="mais/a-receber"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaAReceber />
            </Suspense>
          }
        />
        <Route
          path="mais/a-receber/:responsavelId"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaResponsavelAReceber />
            </Suspense>
          }
        />
        <Route
          path="mais/reserva"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaReserva />
            </Suspense>
          }
        />
        <Route
          path="mais/anual"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaAnual />
            </Suspense>
          }
        />
        <Route path="mais/configuracoes" element={<PaginaConfiguracoes />} />
        <Route
          path="mais/configuracoes/importar"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaImportarPlanilha />
            </Suspense>
          }
        />
        <Route
          path="mais/admin"
          element={
            <Admin>
              <PaginaAdmin />
            </Admin>
          }
        />
        <Route
          path="mais/admin/usuarios"
          element={
            <Admin>
              <PaginaUsuarios />
            </Admin>
          }
        />
        <Route
          path="mais/admin/convites"
          element={
            <Admin>
              <PaginaConvites />
            </Admin>
          }
        />
        <Route
          path="mais/admin/auditoria"
          element={
            <Admin>
              <PaginaAuditoria />
            </Admin>
          }
        />
      </Route>
    </Routes>
  );
}
```
