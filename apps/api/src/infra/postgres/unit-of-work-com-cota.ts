import type { MetaDeExecucao } from '../../application/base-use-case';
import type { GuardaDeCota } from '../../application/cota';
import { DECLARACOES_DE_COTA } from '../../application/declaracoes-de-cota';
import { falha, type Result } from '../../shared-kernel';
import type { Conexao } from './conexao';
import type { UnitOfWork } from './unit-of-work';

/**
 * RN-PLA-04: nos módulos financeiros, o caso de uso que grava recusa `SOMENTE_LEITURA` antes de começar,
 * na mesma transação. Quem não está na lista de declarações é tratado como escrita (lado seguro).
 */
export class UnitOfWorkComCota implements UnitOfWork {
  constructor(
    private readonly interno: UnitOfWork,
    private readonly guarda: GuardaDeCota<Conexao>,
  ) {}

  executar<T, E>(fn: (cx: Conexao) => Promise<Result<T, E>>, meta?: MetaDeExecucao): Promise<Result<T, E>> {
    const usuarioId = meta?.usuarioId ?? null;
    const grava = meta !== undefined && DECLARACOES_DE_COTA[meta.casoDeUso]?.tipo !== 'leitura';
    if (usuarioId === null || !grava) return this.interno.executar(fn, meta);
    return this.interno.executar(async (cx) => {
      const liberado = await this.guarda.garantirEscrita(cx, usuarioId);
      // O erro é de negócio e sai como está; o tipo `E` do chamador é só o do caso de uso.
      if (!liberado.ok) return falha(liberado.erro as unknown as E);
      return fn(cx);
    }, meta);
  }
}
