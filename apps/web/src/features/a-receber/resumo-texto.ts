import { descricaoComParcela, type ExtratoResponsavelDto, formatarBRL } from '@extrato/shared';
import { formatarData } from '../../lib/formatadores';
import { textos } from '../../lib/textos';

const T = textos.aReceber;

type Movimento = ExtratoResponsavelDto['movimentos'][number];

/**
 * Ordem cronológica, igual à da API (`settlement/domain/saldo.ts`): data, depois origem no mesmo dia
 * (lançamentos antes dos acertos: o acerto do dia quita o que foi gasto até ele), depois id dentro da
 * origem. O corte do resumo usa esta chave, não a posição na lista.
 */
const ORDEM_NO_DIA = { LANCAMENTO: 0, ACERTO: 1 } as const;
function compararMovimentos(a: Movimento, b: Movimento): number {
  return (
    (a.data < b.data ? -1 : a.data > b.data ? 1 : 0) ||
    ORDEM_NO_DIA[a.origem] - ORDEM_NO_DIA[b.origem] ||
    a.id - b.id
  );
}

/** Efeito no saldo a receber (RN-ARE-02): despesa soma, estorno subtrai. */
const efeito = (m: Extract<Movimento, { origem: 'LANCAMENTO' }>) =>
  m.tipo === 'ESTORNO' ? -m.valor : m.valor;

const comSinal = (v: number) => (v < 0 ? `−${formatarBRL(-v)}` : formatarBRL(v));

/**
 * HU-23 #5: saldo anterior, movimentos depois do último acerto (data crescente) e a situação atual.
 * Saldo anterior = saldo − soma dos movimentos listados (com sinal): o texto fecha com o saldo.
 */
export function montarResumoAReceber(e: ExtratoResponsavelDto): string {
  const nome = e.responsavel.nome;
  let ultimoAcerto: Movimento | null = null;
  for (const m of e.movimentos) {
    if (m.origem === 'ACERTO' && (!ultimoAcerto || compararMovimentos(m, ultimoAcerto) > 0)) ultimoAcerto = m;
  }
  const recentes = e.movimentos
    .filter(
      (m): m is Extract<Movimento, { origem: 'LANCAMENTO' }> =>
        m.origem === 'LANCAMENTO' && (!ultimoAcerto || compararMovimentos(m, ultimoAcerto) > 0),
    )
    .sort(compararMovimentos);
  const anterior = e.saldo - recentes.reduce((s, m) => s + efeito(m), 0);
  const linhas = [`Resumo de ${nome}`];
  if (e.truncado) linhas.push(T.truncado);
  linhas.push(`${T.saldoAnterior} ${comSinal(anterior)}`);
  for (const m of recentes) {
    const descricao = descricaoComParcela(m.descricao, m.parcela);
    linhas.push(`${formatarData(m.data)}  ${descricao}  ${comSinal(efeito(m))}`);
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
