import { descricaoComParcela, type ExtratoResponsavelDto, formatarBRL } from '@extrato/shared';
import { formatarData } from '../../lib/formatadores';
import { textos } from '../../lib/textos';

const T = textos.aReceber;

/** HU-23 #5: movimentos depois do último acerto (data crescente) e a situação atual. */
export function montarResumoAReceber(e: ExtratoResponsavelDto): string {
  const nome = e.responsavel.nome;
  // `movimentos` vem em data/id decrescentes: o primeiro acerto da lista é o mais recente.
  const indiceAcerto = e.movimentos.findIndex((m) => m.origem === 'ACERTO');
  const recentes = indiceAcerto === -1 ? e.movimentos : e.movimentos.slice(0, indiceAcerto);
  const linhas = [`Resumo de ${nome}`];
  if (e.truncado) linhas.push(T.truncado);
  for (const m of [...recentes].reverse()) {
    if (m.origem !== 'LANCAMENTO') continue;
    const descricao = descricaoComParcela(m.descricao, m.parcela);
    const valor = m.tipo === 'ESTORNO' ? `−${formatarBRL(m.valor)}` : formatarBRL(m.valor);
    linhas.push(`${formatarData(m.data)}  ${descricao}  ${valor}`);
  }
  const abs = formatarBRL(Math.abs(e.saldo));
  linhas.push(
    e.situacao === 'DEVE_A_VOCE'
      ? `${T.deveAVoce(nome)} ${abs}`
      : e.situacao === 'VOCE_DEVE'
        ? `${T.voceDeve(nome)} ${abs}`
        : `${T.quitado} com ${nome}.`,
  );
  return linhas.join('\n');
}
