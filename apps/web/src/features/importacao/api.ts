import type { MapeamentoPlanilha, PreviaPlanilhaDto, ResultadoImportacaoDto } from '@extrato/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '../auth/ProvedorSessao';

export interface VarsPlanilha {
  arquivo: File;
  mapeamento: MapeamentoPlanilha;
}

function formulario({ arquivo, mapeamento }: VarsPlanilha): FormData {
  const form = new FormData();
  form.append('arquivo', arquivo);
  form.append('mapeamento', JSON.stringify(mapeamento));
  return form;
}

export function usePreviaPlanilha() {
  const api = useApi();
  return useMutation({
    mutationFn: (v: VarsPlanilha) =>
      api.requisitar<PreviaPlanilhaDto>('/importacoes/planilha/previa', {
        metodo: 'POST',
        corpo: formulario(v),
      }),
  });
}

export function useImportarPlanilha() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: VarsPlanilha) =>
      api.requisitar<ResultadoImportacaoDto>('/importacoes/planilha', {
        metodo: 'POST',
        corpo: formulario(v),
      }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['lancamentos'] }),
        qc.invalidateQueries({ queryKey: ['resumo-mes'] }),
      ]),
  });
}
