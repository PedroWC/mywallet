import { type DataCivil, ehDataCivil, ultimoDiaDoMes } from '../data-civil';
import { ErroDeNegocio } from '../erros';
import { falha, ok, type Result } from '../result';

const ANO_MIN = 2000;
const ANO_MAX = 2100;
const FORMATO = /^(\d{4})-(\d{2})$/;

const dois = (n: number): string => String(n).padStart(2, '0');

/** Mês de competência (YYYY-MM). Imutável. */
export class Competencia {
  private constructor(
    readonly ano: number,
    readonly mes: number,
  ) {
    Object.freeze(this);
  }

  static de(ano: number, mes: number): Competencia {
    if (!Number.isInteger(ano) || ano < ANO_MIN || ano > ANO_MAX) {
      throw new RangeError(`Ano fora de ${ANO_MIN}..${ANO_MAX}: ${ano}`);
    }
    if (!Number.isInteger(mes) || mes < 1 || mes > 12) {
      throw new RangeError(`Mês fora de 1..12: ${mes}`);
    }
    return new Competencia(ano, mes);
  }

  static parse(texto: string): Result<Competencia> {
    const m = FORMATO.exec(texto);
    if (m) {
      const ano = Number(m[1]);
      const mes = Number(m[2]);
      if (ano >= ANO_MIN && ano <= ANO_MAX && mes >= 1 && mes <= 12) {
        return ok(new Competencia(ano, mes));
      }
    }
    return falha(
      new ErroDeNegocio('VALIDACAO', 'COMPETENCIA_INVALIDA', 'Competência inválida. Use o formato AAAA-MM.'),
    );
  }

  static daData(d: DataCivil): Competencia {
    if (!ehDataCivil(d)) throw new RangeError(`Data civil inválida: ${d}`);
    return Competencia.de(Number(d.slice(0, 4)), Number(d.slice(5, 7)));
  }

  adicionarMeses(n: number): Competencia {
    const total = this.ano * 12 + (this.mes - 1) + n;
    return Competencia.de(Math.floor(total / 12), (((total % 12) + 12) % 12) + 1);
  }

  proxima(): Competencia {
    return this.adicionarMeses(1);
  }

  anterior(): Competencia {
    return this.adicionarMeses(-1);
  }

  primeiroDia(): DataCivil {
    return `${this.toString()}-01`;
  }

  ultimoDia(): DataCivil {
    return `${this.toString()}-${dois(this.diasNoMes())}`;
  }

  diasNoMes(): number {
    return ultimoDiaDoMes(this.ano, this.mes);
  }

  equals(o: Competencia): boolean {
    return this.ano === o.ano && this.mes === o.mes;
  }

  compare(o: Competencia): -1 | 0 | 1 {
    const a = this.ano * 12 + this.mes;
    const b = o.ano * 12 + o.mes;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  toString(): string {
    return `${this.ano}-${dois(this.mes)}`;
  }
}
