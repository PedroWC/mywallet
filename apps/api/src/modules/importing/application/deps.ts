import type { GuardaDeCota } from '../../../application/cota';
import type { GravadorDeImportados } from '../../ledger/application/importacao-lancamentos';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import type { LeitorDePlanilha, RepositorioImportacoes } from '../domain';

export interface DepsImporting<Cx> {
  /** ADR-18: ponto único do limite do plano; os casos de uso que criam recurso limitado o chamam. */
  guarda: GuardaDeCota<Cx>;
  leitor: LeitorDePlanilha;
  cadastros: (cx: Cx, usuarioId: number) => ConsultaCadastros;
  /** Porta de aplicação do `ledger` (o `importing` não grava em `lancamento` direto). */
  gravador: (cx: Cx, usuarioId: number) => GravadorDeImportados;
  importacoes: (cx: Cx, usuarioId: number) => RepositorioImportacoes;
  /** SHA-256 hex de texto (chave RN-IMP-06) ou dos bytes do arquivo (hash da importação). */
  sha256: (entrada: string | Uint8Array) => string;
}
