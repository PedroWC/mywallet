import type { Permissao } from '@extrato/shared';
import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { RotaAdmin, RotaProtegida, RotaPublica } from '../features/auth/guardas';
import { PaginaMes } from '../features/mes/PaginaMes';
import { textos } from '../lib/textos';
import { useTituloDaRota } from '../lib/useTitulo';
import { AppShell } from './layout/AppShell';

const importarEntrar = () => import('../features/auth/PaginaEntrar');
const importarLancamentos = () => import('../features/lancamentos/PaginaLancamentos');
const importarFaturas = () => import('../features/faturas/PaginaFaturas');

const PAGINAS_DE_ENTRADA: Record<string, () => Promise<unknown>> = {
  // Quem abre a raiz sem sessão cai no login; com sessão, o mês já está no pacote principal.
  '/': importarEntrar,
  '/entrar': importarEntrar,
  '/lancamentos': importarLancamentos,
  '/faturas': importarFaturas,
};

/**
 * Baixa a tela de entrada junto com a renovação da sessão. Sem isto o `lazy` só pediria o arquivo depois da
 * resposta do servidor, uma ida a mais na rede do celular (medido: ~170 ms a 150 ms de latência). A do mês,
 * que é a inicial do app, vem no pacote principal pelo mesmo motivo. Falha aqui não importa: o `lazy` pede de
 * novo e, se falhar também, o `ErrorBoundary` mostra a tela com "Recarregar".
 */
export async function adiantarPagina(caminho: string): Promise<void> {
  await PAGINAS_DE_ENTRADA[caminho]?.().catch(() => {});
}

const PaginaAceitarConvite = lazy(() =>
  import('../features/auth/PaginaAceitarConvite').then((m) => ({ default: m.PaginaAceitarConvite })),
);
const PaginaEntrar = lazy(() => importarEntrar().then((m) => ({ default: m.PaginaEntrar })));
const PaginaEsqueciSenha = lazy(() =>
  import('../features/auth/PaginaEsqueciSenha').then((m) => ({ default: m.PaginaEsqueciSenha })),
);
const PaginaRedefinirSenha = lazy(() =>
  import('../features/auth/PaginaRedefinirSenha').then((m) => ({ default: m.PaginaRedefinirSenha })),
);
const PaginaConfiguracoes = lazy(() =>
  import('../features/configuracoes/PaginaConfiguracoes').then((m) => ({ default: m.PaginaConfiguracoes })),
);
const SecaoAcessoAgentes = lazy(() =>
  import('../features/configuracoes/SecaoAcessoAgentes').then((m) => ({ default: m.SecaoAcessoAgentes })),
);
const SecaoMeusDados = lazy(() =>
  import('../features/configuracoes/SecaoMeusDados').then((m) => ({ default: m.SecaoMeusDados })),
);
const SecaoPreferencias = lazy(() =>
  import('../features/configuracoes/SecaoPreferencias').then((m) => ({ default: m.SecaoPreferencias })),
);
const SecaoSenha = lazy(() =>
  import('../features/configuracoes/SecaoSenha').then((m) => ({ default: m.SecaoSenha })),
);
const SecaoSessoes = lazy(() =>
  import('../features/configuracoes/SecaoSessoes').then((m) => ({ default: m.SecaoSessoes })),
);
const SubpaginaConfiguracao = lazy(() =>
  import('../features/configuracoes/SubpaginaConfiguracao').then((m) => ({
    default: m.SubpaginaConfiguracao,
  })),
);
const PaginaFaturas = lazy(() => importarFaturas().then((m) => ({ default: m.PaginaFaturas })));
const PaginaLancamentos = lazy(() => importarLancamentos().then((m) => ({ default: m.PaginaLancamentos })));
const PaginaMais = lazy(() => import('../features/mais/PaginaMais').then((m) => ({ default: m.PaginaMais })));
const PaginaAdmin = lazy(() =>
  import('../features/admin/PaginaAdmin').then((m) => ({ default: m.PaginaAdmin })),
);
const PaginaUsuarios = lazy(() =>
  import('../features/admin/PaginaUsuarios').then((m) => ({ default: m.PaginaUsuarios })),
);
const PaginaConvites = lazy(() =>
  import('../features/admin/PaginaConvites').then((m) => ({ default: m.PaginaConvites })),
);
const PaginaMetricas = lazy(() =>
  import('../features/admin/PaginaMetricas').then((m) => ({ default: m.PaginaMetricas })),
);
const PaginaCadastroAdmin = lazy(() =>
  import('../features/admin/PaginaCadastro').then((m) => ({ default: m.PaginaCadastro })),
);
const PaginaCadastro = lazy(() =>
  import('../features/cadastro/PaginaCadastro').then((m) => ({ default: m.PaginaCadastro })),
);
const PaginaConfirmarCadastro = lazy(() =>
  import('../features/cadastro/PaginaConfirmarCadastro').then((m) => ({
    default: m.PaginaConfirmarCadastro,
  })),
);
const PaginaTextoLegal = lazy(() =>
  import('../features/cadastro/PaginaTextoLegal').then((m) => ({ default: m.PaginaTextoLegal })),
);
const PaginaCobranca = lazy(() =>
  import('../features/admin/PaginaCobranca').then((m) => ({ default: m.PaginaCobranca })),
);
const PaginaPlanos = lazy(() =>
  import('../features/admin/PaginaPlanos').then((m) => ({ default: m.PaginaPlanos })),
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

const PaginaPlanosPublica = lazy(() =>
  import('../features/plano/PaginaPlanosPublica').then((m) => ({ default: m.PaginaPlanosPublica })),
);

const PaginaPlano = lazy(() =>
  import('../features/plano/PaginaPlano').then((m) => ({ default: m.PaginaPlano })),
);

const PaginaEtiquetas = lazy(() =>
  import('../features/etiquetas/PaginaEtiquetas').then((m) => ({ default: m.PaginaEtiquetas })),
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

const PaginaVeiculo = lazy(() =>
  import('../features/veiculo/PaginaVeiculo').then((m) => ({ default: m.PaginaVeiculo })),
);

const SUBROTAS_DE_CONFIGURACOES = [
  { caminho: 'preferencias', titulo: textos.configuracoes.preferencias, Secao: SecaoPreferencias },
  { caminho: 'meus-dados', titulo: textos.configuracoes.meusDados, Secao: SecaoMeusDados },
  { caminho: 'senha', titulo: textos.configuracoes.senha, Secao: SecaoSenha },
  { caminho: 'sessoes', titulo: textos.configuracoes.sessoes, Secao: SecaoSessoes },
  { caminho: 'agentes', titulo: textos.configuracoes.agentes, Secao: SecaoAcessoAgentes },
] as const;

function Publica({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>{children}</Suspense>;
}

function Admin({ permissao, children }: { permissao?: Permissao; children: React.ReactNode }) {
  return (
    <RotaAdmin {...(permissao ? { permissao } : {})}>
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
            <Publica>
              <PaginaEntrar />
            </Publica>
          </RotaPublica>
        }
      />
      <Route
        path="esqueci-senha"
        element={
          <RotaPublica>
            <Publica>
              <PaginaEsqueciSenha />
            </Publica>
          </RotaPublica>
        }
      />
      <Route
        path="redefinir-senha/:token"
        element={
          <Publica>
            <PaginaRedefinirSenha />
          </Publica>
        }
      />
      <Route
        path="convite/:token"
        element={
          <Publica>
            <PaginaAceitarConvite />
          </Publica>
        }
      />
      <Route
        path="cadastro"
        element={
          <RotaPublica>
            <Publica>
              <PaginaCadastro />
            </Publica>
          </RotaPublica>
        }
      />
      <Route
        path="confirmar-cadastro/:token"
        element={
          <Publica>
            <PaginaConfirmarCadastro />
          </Publica>
        }
      />
      <Route
        path="planos"
        element={
          <Publica>
            <PaginaPlanosPublica />
          </Publica>
        }
      />
      {(['termos', 'privacidade'] as const).map((tipo) => (
        <Route
          key={tipo}
          path={tipo}
          element={
            <Publica>
              <PaginaTextoLegal tipo={tipo} />
            </Publica>
          }
        />
      ))}
      <Route
        element={
          <RotaProtegida>
            <AppShell />
          </RotaProtegida>
        }
      >
        <Route index element={<Navigate to="/mes" replace />} />
        <Route path="mes" element={<PaginaMes />} />
        <Route
          path="lancamentos"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaLancamentos />
            </Suspense>
          }
        />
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
        <Route
          path="faturas"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaFaturas />
            </Suspense>
          }
        />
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
        <Route
          path="mais"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaMais />
            </Suspense>
          }
        />
        <Route
          path="mais/cadastros"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaCadastros />
            </Suspense>
          }
        />
        <Route
          path="mais/plano"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaPlano />
            </Suspense>
          }
        />
        <Route
          path="mais/etiquetas"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaEtiquetas />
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
          path="mais/veiculo"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaVeiculo />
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
        <Route
          path="mais/configuracoes"
          element={
            <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
              <PaginaConfiguracoes />
            </Suspense>
          }
        />
        {SUBROTAS_DE_CONFIGURACOES.map(({ caminho, titulo, Secao }) => (
          <Route
            key={caminho}
            path={`mais/configuracoes/${caminho}`}
            element={
              <Suspense fallback={<p role="status">{textos.estado.carregando}</p>}>
                <SubpaginaConfiguracao titulo={titulo}>
                  <Secao />
                </SubpaginaConfiguracao>
              </Suspense>
            }
          />
        ))}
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
            <Admin permissao="CONTAS_VER">
              <PaginaUsuarios />
            </Admin>
          }
        />
        <Route
          path="mais/admin/metricas"
          element={
            <Admin permissao="METRICAS_VER">
              <PaginaMetricas />
            </Admin>
          }
        />
        <Route
          path="mais/admin/convites"
          element={
            <Admin permissao="SISTEMA">
              <PaginaConvites />
            </Admin>
          }
        />
        <Route
          path="mais/admin/cadastro"
          element={
            <Admin permissao="SISTEMA">
              <PaginaCadastroAdmin />
            </Admin>
          }
        />
        <Route
          path="mais/admin/planos"
          element={
            <Admin permissao="SISTEMA">
              <PaginaPlanos />
            </Admin>
          }
        />
        <Route
          path="mais/admin/cobranca"
          element={
            <Admin permissao="COBRANCAS_VER">
              <PaginaCobranca />
            </Admin>
          }
        />
        <Route
          path="mais/admin/auditoria"
          element={
            <Admin permissao="SISTEMA">
              <PaginaAuditoria />
            </Admin>
          }
        />
      </Route>
    </Routes>
  );
}
