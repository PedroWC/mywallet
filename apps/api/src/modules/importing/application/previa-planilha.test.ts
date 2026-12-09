import { describe, expect, test } from 'bun:test';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { ok } from '../../../shared-kernel';
import type { PlanilhaLida } from '../domain';
import type { DepsImporting } from './deps';
import { PreviaPlanilha } from './previa-planilha';

const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0]);
const CTX = { usuarioId: 1, papel: 'USER' as const, requestId: 't' };
const CABECALHO = ['Data', 'Estabelecimento', 'Valor', 'Proprietário', 'Categoria', 'isPg', 'Obs'];
const LONGO = 'P'.repeat(100);

function previa(planilha: PlanilhaLida) {
  const uow: UnidadeDeTrabalho<'cx'> = { executar: (fn) => fn('cx') };
  const deps = {
    leitor: { ler: async () => ok(planilha) },
    cadastros: () => ({
      meio: async (id: number) => ({ id, nome: 'm', tipo: 'CREDITO', diaFechamento: 10, ativo: true }),
      responsavel: async (id: number) => ({ id, nome: 'r', titular: true, ativo: true }),
      categorias: async () => [],
    }),
    gravador: () => ({ existentes: async () => new Set<string>() }),
    importacoes: () => ({}),
    sha256: (s: string | Uint8Array) => String(s),
  } as unknown as DepsImporting<'cx'>;
  return new PreviaPlanilha(uow, deps);
}

const linhas = (valores: unknown[][]): PlanilhaLida => ({
  abas: [
    {
      nome: 'Novembro26',
      linhas: [CABECALHO, ...valores].map((v, i) => ({ numero: i + 1, valores: v as never })),
    },
  ],
});

const mapa = (itens: { valor: string; ignorar?: boolean }[]) => ({
  proprietarios: itens.map((i) => ({
    valor: i.valor,
    meioPagamentoId: i.ignorar ? null : 1,
    responsavelId: i.ignorar ? null : 1,
    ignorar: i.ignorar ?? false,
  })),
  palavrasReceita: ['salario'],
  palavrasEstorno: ['estorno'],
});

describe('PreviaPlanilha (revisão final #11)', () => {
  test('ambíguas contam só as linhas que seriam importadas', async () => {
    const r = await previa(
      linhas([
        ['05/11/2026', 'Ajuste A', -10, 'C6'],
        ['06/11/2026', 'Ajuste B', -10, 'S'],
        ['07/11/2026', 'Ajuste C', -10, 'X'],
      ]),
    ).rodar({ bytes: ZIP, mapeamento: mapa([{ valor: 'C6' }, { valor: 'S', ignorar: true }]) }, CTX);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.valor.contagem.aImportar).toBe(1);
      expect(r.valor.contagem.ambiguas).toBe(1);
    }
  });

  test('proprietário com mais de 80 caracteres volta cortado em 80 e o mapa com ele importa a linha', async () => {
    const planilha = linhas([['05/11/2026', 'Loja', 10, LONGO]]);
    const lida = await previa(planilha).rodar({ bytes: ZIP, mapeamento: mapa([]) }, CTX);
    expect(lida.ok && lida.valor.proprietarios).toEqual([{ valor: 'P'.repeat(80), linhas: 1 }]);
    const r = await previa(planilha).rodar(
      { bytes: ZIP, mapeamento: mapa([{ valor: 'P'.repeat(80) }]) },
      CTX,
    );
    expect(r.ok && r.valor.contagem.aImportar).toBe(1);
  });

  test('estabelecimento que normaliza para vazio depois do corte em 200 é pendência (não chega ao banco)', async () => {
    const r = await previa(linhas([['05/11/2026', `${'-'.repeat(200)}Loja`, 10, 'C6']])).rodar(
      { bytes: ZIP, mapeamento: mapa([{ valor: 'C6' }]) },
      CTX,
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.valor.contagem.aImportar).toBe(0);
      expect(r.valor.problemas.map((p) => p.motivo)).toContain('ESTABELECIMENTO_VAZIO');
    }
  });
});
