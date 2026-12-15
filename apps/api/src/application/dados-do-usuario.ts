import type { SecaoExportacao } from '@extrato/shared';

/**
 * Portas de aplicação pelas quais cada módulo exporta (RF-CFG-02) e remove (RF-CFG-03) só as
 * próprias tabelas do usuário. `identity` orquestra recebendo-as pela raiz de composição.
 */
export interface ExportadorDeDados<Cx> {
  /** Seções do módulo, só do `usuarioId` dado, ordenadas por `id`; valores em centavos. */
  exportar(cx: Cx, usuarioId: number): Promise<Partial<Record<SecaoExportacao, unknown[]>>>;
}

export interface RemovedorDeDados<Cx> {
  /** Remove as linhas do usuário nas tabelas do módulo, filhos antes dos pais. */
  remover(cx: Cx, usuarioId: number): Promise<void>;
}

export type DadosDoUsuarioDoModulo<Cx> = ExportadorDeDados<Cx> & RemovedorDeDados<Cx>;
