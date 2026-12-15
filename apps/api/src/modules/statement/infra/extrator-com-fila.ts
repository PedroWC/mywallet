import { falha, type Result } from '../../../shared-kernel';
import { type ExtratorTextoPdf, extracoesOcupadas } from '../domain';

export interface OpcoesFila {
  /** Extrações simultâneas no processo (padrão 2). */
  maxSimultaneas?: number;
  /** Espera máxima na fila antes de responder 429 (padrão 10 s). */
  esperaMaximaMs?: number;
}

/**
 * RNF-08: semáforo global sobre o extrator (o pdf.js usa CPU da thread principal). No máximo
 * `maxSimultaneas` extrações ao mesmo tempo; a seguinte espera na fila (ordem de chegada) e, se a vez
 * não chegar em `esperaMaximaMs`, recebe 429 `MUITAS_REQUISICOES`. Escolha mais simples que cobre os
 * dois casos: rajada curta espera; sobrecarga sustentada é recusada sem enfileirar sem fim. A espera
 * acontece fora da transação (a importação extrai antes de abrir a UoW de escrita).
 */
export class ExtratorComFila implements ExtratorTextoPdf {
  private ativas = 0;
  private readonly fila: (() => void)[] = [];
  private readonly max: number;
  private readonly esperaMs: number;

  constructor(
    private readonly interno: ExtratorTextoPdf,
    o: OpcoesFila = {},
  ) {
    this.max = o.maxSimultaneas ?? 2;
    this.esperaMs = o.esperaMaximaMs ?? 10_000;
  }

  async extrair(bytes: Uint8Array, senha?: string): Promise<Result<string>> {
    if (!(await this.entrar())) return falha(extracoesOcupadas());
    try {
      return await this.interno.extrair(bytes, senha);
    } finally {
      this.sair();
    }
  }

  private entrar(): Promise<boolean> {
    if (this.ativas < this.max) {
      this.ativas += 1;
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const suaVez = () => {
        clearTimeout(timer);
        resolve(true);
      };
      const timer = setTimeout(() => {
        const i = this.fila.indexOf(suaVez);
        if (i >= 0) this.fila.splice(i, 1);
        resolve(false);
      }, this.esperaMs);
      this.fila.push(suaVez);
    });
  }

  /** A vaga passa direto para o próximo da fila (sem decrementar), ou é liberada. */
  private sair(): void {
    const proximo = this.fila.shift();
    if (proximo) proximo();
    else this.ativas -= 1;
  }
}
