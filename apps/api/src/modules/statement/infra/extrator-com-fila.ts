import { Fila, type OpcoesFila } from '../../../infra/isolado/fila';
import { falha, type Result } from '../../../shared-kernel';
import { type ExtratorTextoPdf, extracoesOcupadas } from '../domain';

/**
 * RNF-08: fila global sobre o extrator (a leitura de PDF custa CPU e memória). Sem vaga no prazo, 429
 * `MUITAS_REQUISICOES`. A espera acontece fora da transação (a importação extrai antes de abrir a UoW de escrita).
 */
export class ExtratorComFila implements ExtratorTextoPdf {
  private readonly fila: Fila;

  constructor(
    private readonly interno: ExtratorTextoPdf,
    o: OpcoesFila = {},
  ) {
    this.fila = new Fila(o);
  }

  async extrair(bytes: Uint8Array, senha?: string): Promise<Result<string>> {
    const r = await this.fila.executar(() => this.interno.extrair(bytes, senha));
    return r.entrou ? r.valor : falha(extracoesOcupadas());
  }
}
