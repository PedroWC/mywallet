import type { Funcionalidade, RecursoLimitado, Result } from '../shared-kernel';

/**
 * ADR-18: ponto único que aplica o limite do plano. Roda na mesma transação do caso de uso (`cx`),
 * antes de gravar; estouro devolve `COTA_EXCEDIDA` (RN-PLA-03) e o caso de uso não grava nada.
 */
export interface GuardaDeCota<Cx> {
  /** `quantidade` é quanto o caso de uso vai criar agora (parcelas, itens importados). */
  garantir(cx: Cx, usuarioId: number, recurso: RecursoLimitado, quantidade: number): Promise<Result<void>>;
  /**
   * Para gravação em lote idempotente, em que só o gravador sabe quantas linhas eram novas: chame
   * depois de gravar, com `criados` = quantas entraram agora. Passa se não entrou nada; senão recusa
   * quando o uso (já com elas) passa do limite, e o rollback da unidade de trabalho desfaz tudo.
   */
  garantirDepois(cx: Cx, usuarioId: number, recurso: RecursoLimitado, criados: number): Promise<Result<void>>;
  /** `mesesDeHistorico`: recusa competência anterior à janela do plano (só criação e importação). */
  garantirHistorico(cx: Cx, usuarioId: number, competencia: string): Promise<Result<void>>;
  /** RN-PLA-04: assinatura `SOMENTE_LEITURA` não cria nem edita recurso financeiro. */
  garantirEscrita(cx: Cx, usuarioId: number): Promise<Result<void>>;
  /** RN-FUN-01: `FUNCIONALIDADE_NAO_INCLUIDA` quando o plano que vale agora a desliga. */
  garantirFuncionalidade(cx: Cx, usuarioId: number, funcionalidade: Funcionalidade): Promise<Result<void>>;
}

/**
 * Cada caso de uso financeiro declara aqui o que faz com a cota (RN-PLA-02). Um teste de varredura
 * quebra a CI se uma classe que estende `CasoDeUsoFinanceiro` não estiver na lista ou se a declaração
 * não bater com o código.
 *
 * - `leitura`: não escreve; passa mesmo em `SOMENTE_LEITURA`.
 * - `escrita`: grava, mas não cria recurso limitado (editar, excluir, conferir); `SOMENTE_LEITURA` recusa.
 * - `consome`: cria recurso limitado e chama `GuardaDeCota.garantir` para cada recurso listado.
 */
export type DeclaracaoDeCota = (
  | { tipo: 'leitura' }
  | { tipo: 'escrita'; motivo: string }
  | { tipo: 'consome'; recursos: readonly RecursoLimitado[]; historico?: boolean }
) & {
  /** RN-FUN-01: o caso de uso inteiro depende desta funcionalidade do plano. */
  funcionalidade?: Funcionalidade;
};

export const leitura: DeclaracaoDeCota = { tipo: 'leitura' };
export const escrita = (motivo: string): DeclaracaoDeCota => ({ tipo: 'escrita', motivo });
export const consome = (recursos: readonly RecursoLimitado[], historico = false): DeclaracaoDeCota => ({
  tipo: 'consome',
  recursos,
  historico,
});
