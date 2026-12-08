import type { Centavos } from '../../../shared-kernel';
import type { GrupoOrcamento } from './agregados';

export type SituacaoOrcamento = 'NEUTRO' | 'ATENCAO' | 'EXCEDIDO';

export interface LimiteDeGrupo {
  grupo: GrupoOrcamento;
  percentual: number;
  limite: Centavos;
}

export interface GrupoAvaliado extends LimiteDeGrupo {
  consumo: Centavos;
  uso: number | null;
  situacao: SituacaoOrcamento;
}

export interface OrcamentoAvaliado {
  grupos: GrupoAvaliado[];
  naoClassificado: Centavos;
}

/** Strategy do 50/30/20 (`docs/06` §6): `null` quando o modo está desligado (RN-ORC-01). */
export interface PoliticaDeOrcamento {
  limites(receitas: Centavos): readonly LimiteDeGrupo[] | null;
}

export class SemModoOrcamento implements PoliticaDeOrcamento {
  limites(_receitas: Centavos): null {
    return null;
  }
}

export class Modo503020 implements PoliticaDeOrcamento {
  constructor(private readonly p: { necessidades: number; desejos: number; poupanca: number }) {}

  /** RN-ORC-03: limite = percentual × receitas do mês, arredondado ao centavo. */
  limites(receitas: Centavos): readonly LimiteDeGrupo[] {
    const limite = (pct: number) => Math.round((receitas * pct) / 100);
    return [
      { grupo: 'NECESSIDADES', percentual: this.p.necessidades, limite: limite(this.p.necessidades) },
      { grupo: 'DESEJOS', percentual: this.p.desejos, limite: limite(this.p.desejos) },
      { grupo: 'POUPANCA_DIVIDAS', percentual: this.p.poupanca, limite: limite(this.p.poupanca) },
    ];
  }
}

/** Subconjunto das preferências que escolhe a política (estrutural; o domínio não depende do `registry`). */
export type PreferenciasDeOrcamento = {
  modoOrcamento: boolean;
  pctNecessidades: number;
  pctDesejos: number;
  pctPoupanca: number;
};

export function politicaPara(prefs: PreferenciasDeOrcamento): PoliticaDeOrcamento {
  if (!prefs.modoOrcamento) return new SemModoOrcamento();
  return new Modo503020({
    necessidades: prefs.pctNecessidades,
    desejos: prefs.pctDesejos,
    poupanca: prefs.pctPoupanca,
  });
}

/**
 * RN-ORC-06 com aritmética inteira: abaixo de 80% neutro; de 80% a 100% (inclusive) atenção; acima, excedido.
 * Limite 0 (receita zero): uso indefinido; qualquer consumo excede.
 */
export function situacaoDoUso(
  consumo: Centavos,
  limite: Centavos,
): { uso: number | null; situacao: SituacaoOrcamento } {
  if (limite <= 0) return { uso: null, situacao: consumo > 0 ? 'EXCEDIDO' : 'NEUTRO' };
  const uso = Math.round((consumo * 100) / limite);
  if (consumo * 100 < 80 * limite) return { uso, situacao: 'NEUTRO' };
  if (consumo * 100 <= 100 * limite) return { uso, situacao: 'ATENCAO' };
  return { uso, situacao: 'EXCEDIDO' };
}

/** RN-ORC-03..06: avalia cada grupo; `null` sem modo (HU-17 #1). Não classificado fica fora dos limites. */
export function avaliarOrcamento(
  politica: PoliticaDeOrcamento,
  receitas: Centavos,
  consumoPorGrupo: Record<GrupoOrcamento, Centavos>,
  naoClassificado: Centavos,
): OrcamentoAvaliado | null {
  const limites = politica.limites(receitas);
  if (limites === null) return null;
  return {
    grupos: limites.map((l) => {
      const consumo = consumoPorGrupo[l.grupo];
      return { ...l, consumo, ...situacaoDoUso(consumo, l.limite) };
    }),
    naoClassificado,
  };
}
