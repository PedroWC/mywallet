import { BOM_UTF8, type CelulaCsv, paraCsv } from '@extrato/shared';
import type { LancamentoDetalhado } from '../application/deps';
import type { TipoLancamento } from '../domain/lancamento';

const CABECALHO = [
  'Data',
  'Competência',
  'Tipo',
  'Estabelecimento',
  'Valor',
  'Meio',
  'Responsável',
  'Categoria',
  'Pago com a reserva',
  'Conferido',
  'Parcela',
  'Observação',
];

const TIPOS: Record<TipoLancamento, string> = {
  DESPESA: 'Despesa',
  RECEITA: 'Receita',
  ESTORNO: 'Estorno',
  APORTE_RESERVA: 'Aporte à reserva',
};

const simNao = (b: boolean) => (b ? 'Sim' : 'Não');

/** `AAAA-MM-DD` -> `dd/MM/aaaa`. */
const dataBr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** RF-REL-02: CSV pt-BR (`;`, CRLF, BOM); valor em centavos formatado sem ponto flutuante. */
export function montarCsvMes(itens: readonly LancamentoDetalhado[]): string {
  const linhas: CelulaCsv[][] = itens.map((l) => {
    const comp = l.competencia.toString();
    return [
      dataBr(l.data),
      `${comp.slice(5, 7)}/${comp.slice(0, 4)}`,
      TIPOS[l.tipo],
      l.estabelecimento,
      l.valor,
      l.meioNome,
      l.responsavelNome,
      l.categoriaNome ?? '',
      simNao(l.pagoComReserva),
      simNao(l.conferido),
      l.parcelaNumero !== null && l.parcelaTotal !== null ? `${l.parcelaNumero}/${l.parcelaTotal}` : '',
      l.observacao ?? '',
    ];
  });
  return BOM_UTF8 + paraCsv([CABECALHO, ...linhas]);
}
