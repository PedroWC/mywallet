export interface OpcoesFila {
  /** Execuções simultâneas no processo (padrão 2). */
  maxSimultaneas?: number;
  /** Espera máxima na fila (padrão 10 s). */
  esperaMaximaMs?: number;
}

export type DesfechoDaFila<T> = { entrou: true; valor: T } | { entrou: false };

/**
 * RNF-08: semáforo para trabalho pesado. No máximo `maxSimultaneas` ao mesmo tempo; o seguinte espera por ordem de
 * chegada e desiste depois de `esperaMaximaMs`. Rajada curta espera; sobrecarga sustentada é recusada.
 */
export class Fila {
  private ativas = 0;
  private readonly espera: (() => void)[] = [];
  private readonly max: number;
  private readonly esperaMs: number;

  constructor(o: OpcoesFila = {}) {
    this.max = o.maxSimultaneas ?? 2;
    this.esperaMs = o.esperaMaximaMs ?? 10_000;
  }

  async executar<T>(tarefa: () => Promise<T>): Promise<DesfechoDaFila<T>> {
    if (!(await this.entrar())) return { entrou: false };
    try {
      return { entrou: true, valor: await tarefa() };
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
        const i = this.espera.indexOf(suaVez);
        if (i >= 0) this.espera.splice(i, 1);
        resolve(false);
      }, this.esperaMs);
      this.espera.push(suaVez);
    });
  }

  /** A vaga passa direto para o próximo da fila (sem decrementar), ou é liberada. */
  private sair(): void {
    const proximo = this.espera.shift();
    if (proximo) proximo();
    else this.ativas -= 1;
  }
}
