import { describe, expect, test } from 'bun:test';
import type { ContextoExecucao, Papel } from './contexto';
import { exigirPermissao, PERMISSOES, type Permissao } from './permissoes';

const ctx = (papel: Papel): ContextoExecucao => ({ usuarioId: 1, papel, requestId: 'r' });
const PAPEIS: Papel[] = ['ADMIN', 'SUPORTE', 'FINANCEIRO', 'USER'];

describe('T2-O8 permissões por papel (RN-PAP-01, D-14)', () => {
  test('T2-O8 CA-P01: a tabela é a da spec', () => {
    const quem = (p: Permissao) => PAPEIS.filter((papel) => PERMISSOES[papel].includes(p));
    expect(quem('CONTAS_VER')).toEqual(['ADMIN', 'SUPORTE', 'FINANCEIRO']);
    expect(quem('CONTAS_ATENDER')).toEqual(['ADMIN', 'SUPORTE']);
    expect(quem('COBRANCAS_VER')).toEqual(['ADMIN', 'SUPORTE', 'FINANCEIRO']);
    expect(quem('PAGAMENTO_REGISTRAR')).toEqual(['ADMIN', 'FINANCEIRO']);
    expect(quem('METRICAS_VER')).toEqual(['ADMIN', 'FINANCEIRO']);
    expect(quem('SISTEMA')).toEqual(['ADMIN']);
    expect(PERMISSOES.USER).toEqual([]);
  });

  test('exigirPermissao: anônimo → não autenticado; sem a permissão → proibido; com ela passa', () => {
    const anonimo = exigirPermissao({ usuarioId: null, papel: null, requestId: 'r' }, 'CONTAS_VER');
    expect(!anonimo.ok && anonimo.erro.code).toBe('NAO_AUTENTICADO');
    const negado = exigirPermissao(ctx('SUPORTE'), 'SISTEMA');
    expect(!negado.ok && [negado.erro.tipo, negado.erro.code, negado.erro.mensagem]).toEqual([
      'PROIBIDO',
      'ACESSO_NEGADO',
      'Acesso negado.',
    ]);
    expect(exigirPermissao(ctx('SUPORTE'), 'CONTAS_ATENDER').ok).toBe(true);
  });
});
