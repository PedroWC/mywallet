import type { PreviaPlanilhaDto, ResultadoImportacaoDto } from '@extrato/shared';
import type { ResultadoImportacao } from '../application/importar-planilha';
import type { PreviaPlanilhaResultado } from '../application/previa-planilha';

const MAX_PROBLEMAS = 200;

export function paraPreviaPlanilhaDto(p: PreviaPlanilhaResultado): PreviaPlanilhaDto {
  return {
    abas: p.abas,
    proprietarios: p.proprietarios,
    contagem: p.contagem,
    problemas: p.problemas.slice(0, MAX_PROBLEMAS).map(({ aba, linha, motivo }) => ({ aba, linha, motivo })),
  };
}

export function paraResultadoImportacaoDto(r: ResultadoImportacao): ResultadoImportacaoDto {
  return {
    importacaoId: r.importacaoId,
    importados: r.importados,
    jaImportados: r.jaImportados,
    ignorados: r.ignorados,
    pendencias: r.pendencias,
  };
}
