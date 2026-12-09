import { describe, expect, test } from 'bun:test';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { falha, ok } from '../../../shared-kernel';
import { planilhaInvalida } from '../domain';
import type { DepsImporting } from './deps';
import { ImportarPlanilha } from './importar-planilha';
import { PreviaPlanilha } from './previa-planilha';

const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]);
const CTX = { usuarioId: 1, papel: 'USER' as const, requestId: 't' };
const MAPA = { proprietarios: [], palavrasReceita: [], palavrasEstorno: [] };

function montar(lerOk: boolean) {
  const ordem: string[] = [];
  const uow: UnidadeDeTrabalho<'cx'> = {
    executar: async (fn) => {
      ordem.push('uow');
      return fn('cx');
    },
  };
  const deps = {
    leitor: {
      ler: async () => {
        ordem.push('ler');
        return lerOk ? ok({ abas: [] }) : falha(planilhaInvalida());
      },
    },
    cadastros: () => ({ categorias: async () => [] }),
    gravador: () => ({ existentes: async () => new Set<string>() }),
    importacoes: () => ({}),
    sha256: () => 'h',
  } as unknown as DepsImporting<'cx'>;
  return { ordem, uow, deps };
}

describe('revisão final #9: o .xlsx é lido antes de abrir a UoW', () => {
  test('prévia: lê e só depois abre a transação', async () => {
    const { ordem, uow, deps } = montar(true);
    await new PreviaPlanilha(uow, deps).rodar({ bytes: ZIP, mapeamento: MAPA }, CTX);
    expect(ordem).toEqual(['ler', 'uow']);
  });

  test('importação: arquivo inválido nem abre a UoW', async () => {
    const { ordem, uow, deps } = montar(false);
    const r = await new ImportarPlanilha(uow, deps).rodar(
      { bytes: ZIP, arquivoNome: 'a.xlsx', mapeamento: MAPA },
      CTX,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro.code).toBe('PLANILHA_INVALIDA');
    expect(ordem).toEqual(['ler']);
  });

  test('sem assinatura ZIP: nem lê nem abre a UoW', async () => {
    const { ordem, uow, deps } = montar(true);
    const r = await new PreviaPlanilha(uow, deps).rodar(
      { bytes: new TextEncoder().encode('texto'), mapeamento: MAPA },
      CTX,
    );
    expect(r.ok).toBe(false);
    expect(ordem).toEqual([]);
  });
});
