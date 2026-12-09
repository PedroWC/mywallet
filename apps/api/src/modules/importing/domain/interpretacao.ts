import {
  type Centavos,
  type Competencia,
  type DataCivil,
  falha,
  normalizarEstabelecimento,
  ok,
  type Result,
} from '../../../shared-kernel';
import { competenciaDaAba } from './abas';
import { type Coluna, localizarCabecalho } from './cabecalho';
import { classificarNegativo, type PalavrasChave } from './classificacao';
import { parseDataPlanilha } from './datas-pt';
import { planilhaSemAbas } from './erros';
import { type PlanilhaLida, textoDaCelula, type ValorCelula } from './planilha';
import { centavosDaCelula } from './valores';

/** Espelha `MotivoProblemaPlanilha` de `@extrato/shared` (o domínio não importa de fora do shared-kernel). */
export type MotivoProblemaPlanilha =
  | 'DATA_INVALIDA'
  | 'VALOR_INVALIDO'
  | 'SEM_MAPEAMENTO'
  | 'NEGATIVO_AMBIGUO'
  | 'CATEGORIA_NAO_ENCONTRADA'
  | 'ESTABELECIMENTO_VAZIO'
  | 'PROPRIETARIO_VAZIO';

export type TipoLancamentoImportado = 'DESPESA' | 'RECEITA' | 'ESTORNO';

export interface LinhaInterpretada {
  aba: string;
  competencia: Competencia;
  /** Linha do Excel (1-based). */
  linha: number;
  data: DataCivil;
  estabelecimento: string;
  /** Sempre positivo; o sinal está em `tipo`. */
  valor: Centavos;
  tipo: TipoLancamentoImportado;
  proprietario: string;
  categoriaId: number | null;
  conferido: boolean;
  pagoComReserva: boolean;
  observacao: string | null;
  /** Texto da chave de idempotência (RN-IMP-06); a aplicação aplica SHA-256. */
  textoChave: string;
}

export interface ProblemaPlanilha {
  aba: string;
  linha: number;
  motivo: MotivoProblemaPlanilha;
}

export interface PlanilhaInterpretada {
  abas: { nome: string; competencia: Competencia; linhas: number }[];
  linhas: LinhaInterpretada[];
  proprietarios: { valor: string; linhas: number }[];
  ignoradas: number;
  problemas: ProblemaPlanilha[];
}

export interface ConfigInterpretacao {
  categorias: { id: number; nome: string }[];
  palavras: PalavrasChave;
}

const MARCA_RESERVA = 'tirado da reserva';

export function interpretarPlanilha(p: PlanilhaLida, c: ConfigInterpretacao): Result<PlanilhaInterpretada> {
  const categorias = new Map<string, number>();
  for (const cat of c.categorias) {
    const chave = normalizarEstabelecimento(cat.nome);
    if (!categorias.has(chave)) categorias.set(chave, cat.id);
  }

  const abas: PlanilhaInterpretada['abas'] = [];
  const linhas: LinhaInterpretada[] = [];
  const problemas: ProblemaPlanilha[] = [];
  const proprietarios = new Map<string, number>();
  let ignoradas = 0;

  for (const aba of p.abas) {
    const competencia = competenciaDaAba(aba.nome);
    if (!competencia) continue;
    const cabecalho = localizarCabecalho(aba.linhas);
    if (!cabecalho) continue;
    let linhasDaAba = 0;

    for (const bruta of aba.linhas) {
      if (bruta.numero <= cabecalho.numero) continue;
      const celula = (col: Coluna): ValorCelula => {
        const i = cabecalho.indices[col];
        return i === undefined ? null : (bruta.valores[i] ?? null);
      };
      const problema = (motivo: MotivoProblemaPlanilha) =>
        problemas.push({ aba: aba.nome, linha: bruta.numero, motivo });

      const celulaData = celula('data');
      const proprietario = textoDaCelula(celula('proprietario'));
      const dataVazia = celulaData === null || (typeof celulaData === 'string' && celulaData.trim() === '');
      if (dataVazia && proprietario === '') {
        ignoradas++; // rodapé ou linha em branco
        continue;
      }
      const valor = centavosDaCelula(celula('valor'));
      if (valor === 'IGNORAR') {
        ignoradas++;
        continue;
      }
      const data = parseDataPlanilha(celulaData);
      if (!data) {
        problema('DATA_INVALIDA');
        continue;
      }
      if (valor === 'INVALIDO') {
        problema('VALOR_INVALIDO');
        continue;
      }

      const estabelecimento = textoDaCelula(celula('estabelecimento'));
      const obsTexto = textoDaCelula(celula('obs'));
      const observacao = obsTexto === '' ? null : obsTexto;

      let tipo: TipoLancamentoImportado = 'DESPESA';
      if (valor.centavos < 0) {
        const cls = classificarNegativo(estabelecimento, observacao, c.palavras);
        tipo = cls.tipo;
        if (cls.ambiguo) problema('NEGATIVO_AMBIGUO');
      }

      const categoriaTexto = textoDaCelula(celula('categoria'));
      let categoriaId: number | null = null;
      if (categoriaTexto !== '' && categoriaTexto !== '?') {
        categoriaId = categorias.get(normalizarEstabelecimento(categoriaTexto)) ?? null;
        if (categoriaId === null) problema('CATEGORIA_NAO_ENCONTRADA');
      }

      linhas.push({
        aba: aba.nome,
        competencia,
        linha: bruta.numero,
        data,
        estabelecimento,
        valor: Math.abs(valor.centavos),
        tipo,
        proprietario,
        categoriaId,
        conferido: normalizarEstabelecimento(textoDaCelula(celula('pg'))) === 'pg',
        pagoComReserva:
          tipo === 'DESPESA' &&
          observacao !== null &&
          normalizarEstabelecimento(observacao).includes(MARCA_RESERVA),
        observacao,
        textoChave: [aba.nome, data, estabelecimento, valor.centavos, bruta.numero].join('|'),
      });
      proprietarios.set(proprietario, (proprietarios.get(proprietario) ?? 0) + 1);
      linhasDaAba++;
    }
    abas.push({ nome: aba.nome, competencia, linhas: linhasDaAba });
  }

  if (abas.length === 0) return falha(planilhaSemAbas());
  return ok({
    abas,
    linhas,
    proprietarios: [...proprietarios].map(([valor, n]) => ({ valor, linhas: n })),
    ignoradas,
    problemas,
  });
}
