import { expect } from 'bun:test';
import type { LancamentoDto } from '@extrato/shared';
import type { QueryClient } from '@tanstack/react-query';
import { waitFor } from '@testing-library/react';
import {
  criarFetchFalso,
  type RotasFalsas,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';
import { Rotas } from '../../app/rotas';
import type { ArmazemFila, ItemFila } from '../../lib/fila-offline/tipos';
import { ProvedorFilaOffline } from './ProvedorFilaOffline';

export const PREFS = {
  toleranciaDias: 3,
  fuso: 'America/Campo_Grande',
  modoOrcamento: false,
  incluirTerceirosNoSaldo: true,
  usarLlm: false,
  convencaoCompetencia: 'FIM_CICLO',
};

export const CONTA = {
  id: 2,
  nome: 'Conta própria (Pix/débito)',
  tipo: 'DEBITO',
  diaFechamento: null,
  diaVencimento: null,
  emissor: null,
  ativo: true,
};
export const C6 = {
  id: 3,
  nome: 'C6 crédito',
  tipo: 'CREDITO',
  diaFechamento: 10,
  diaVencimento: 17,
  emissor: 'C6',
  ativo: true,
};

export function lancamento(extra: Partial<LancamentoDto> = {}): LancamentoDto {
  return {
    id: 7,
    tipo: 'DESPESA',
    data: '2026-12-07',
    competencia: '2026-12',
    competenciaManual: false,
    estabelecimento: 'Comper',
    observacao: null,
    valor: 4590,
    meioPagamento: { id: 2, nome: CONTA.nome },
    responsavel: { id: 1, nome: 'Eu', titular: true },
    categoria: null,
    pagoComReserva: false,
    aConfirmar: false,
    conferido: false,
    emFaturaFechada: false,
    abastecimento: null,
    recorrenciaId: null,
    parcela: null,
    origem: 'APP',
    divisao: [],
    etiquetas: [],
    criadoEm: '2026-12-07T12:00:00Z',
    ...extra,
  };
}

export function pagina(itens: LancamentoDto[], extra: Record<string, unknown> = {}) {
  return {
    itens,
    total: itens.length,
    pagina: 1,
    tamanho: 50,
    totais: { saidas: 0, entradas: 0, liquido: 0 },
    ...extra,
  };
}

let qcAtual: QueryClient | null = null;

/** Espera consultas e mutações em voo terminarem (sem atualizações fora de `act`). */
export async function ocioso() {
  await waitFor(() => expect((qcAtual?.isFetching() ?? 0) + (qcAtual?.isMutating() ?? 0)).toBe(0));
}

export function abrirApp(rota: string, rotas: RotasFalsas = {}, armazem?: ArmazemFila) {
  const f = criarFetchFalso({
    'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
    'GET /api/v1/lancamentos/padroes': () =>
      respostaJson(200, { meioPagamentoId: 2, responsavelId: 1, hoje: '2026-12-07' }),
    'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [CONTA, C6] }),
    'GET /api/v1/responsaveis': () =>
      respostaJson(200, {
        itens: [
          { id: 1, nome: 'Eu', titular: true, ativo: true },
          { id: 4, nome: 'Mãe', titular: false, ativo: true },
        ],
      }),
    'GET /api/v1/categorias': () =>
      respostaJson(200, { itens: [{ id: 7, nome: 'Mercado', grupoOrcamento: 'NECESSIDADES', ativo: true }] }),
    ...rotas,
  });
  const ui = armazem ? (
    <ProvedorFilaOffline armazem={armazem}>
      <Rotas />
    </ProvedorFilaOffline>
  ) : undefined;
  const { queryClient, ...resto } = renderizarComApp(ui, {
    rota,
    fetch: f.fetch,
    sessaoInicial: sessaoDto('USER'),
  });
  qcAtual = queryClient;
  return { ...f, ...resto, queryClient };
}

export async function corpoDe(r: Request | undefined) {
  return JSON.parse(await (r as Request).clone().text());
}

export const listagens = (f: { chamadas: Request[] }) =>
  f.chamadas
    .filter((c) => c.method === 'GET' && new URL(c.url).pathname === '/api/v1/lancamentos')
    .map((c) => new URL(c.url).searchParams);

export function itemDeTeste(n: number, extra: Partial<ItemFila> = {}): ItemFila {
  return {
    id: `i${n}`,
    usuarioId: '1',
    chave: `c${n}`,
    corpo: {
      tipo: 'DESPESA',
      valor: 1250,
      estabelecimento: `Loja ${n}`,
      data: '2026-12-07',
      meioPagamentoId: 2,
      responsavelId: 1,
      categoriaId: null,
      observacao: null,
      pagoComReserva: false,
      confirmarDuplicidade: false,
    },
    criadoEm: new Date().toISOString(),
    estado: 'PENDENTE',
    motivo: null,
    tentativas: 0,
    proximaTentativaEm: new Date(Date.now() + 3_600_000).toISOString(),
    ...extra,
  };
}

// O envio automático do provedor é recusado (503) para o item permanecer na fila durante o teste.
export const ROTAS_SEM_ENVIO = {
  'POST /api/v1/lancamentos': () => respostaProblema(503, 'INDISPONIVEL', 'x'),
};
