import type { Relogio } from '../../../shared-kernel';
import type { LancamentoGateway } from '../../ledger/application/lancamento-gateway';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import type { ExtratorTextoPdf, ParserRegistry, RepositorioFaturas } from '../domain';

export interface DepsStatement<Cx> {
  extrator: ExtratorTextoPdf;
  parsers: ParserRegistry;
  faturas: (cx: Cx, usuarioId: number) => RepositorioFaturas;
  /** Porta de aplicação do `ledger` (o `statement` não grava em `lancamento` direto). */
  lancamentos: (cx: Cx, usuarioId: number) => LancamentoGateway;
  cadastros: (cx: Cx, usuarioId: number) => ConsultaCadastros;
  relogio: Relogio;
  sha256: (b: Uint8Array) => string;
}
