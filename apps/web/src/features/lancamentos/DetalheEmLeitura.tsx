import { descricaoComParcela, formatarCompetenciaCurta, type LancamentoDto } from '@extrato/shared';
import { Icone } from '../../components/Icone';
import { Valor } from '../../components/Valor';
import { formatarData } from '../../lib/formatadores';
import { textos } from '../../lib/textos';

const T = textos.lancamento;
const L = textos.lista.leitura;

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-linha px-4 py-3 first:border-t-0">
      <dt className="shrink-0 text-sm text-texto-2">{rotulo}</dt>
      <dd className="m-0 min-w-0 text-right">{children}</dd>
    </div>
  );
}

/** UX-08 (CA-D02): o lançamento como texto. Editar, duplicar, estornar e excluir ficam nos botões da página. */
export function DetalheEmLeitura({ l }: { l: LancamentoDto }) {
  const sinal = l.tipo === 'DESPESA' || l.tipo === 'APORTE_RESERVA';
  const situacoes = [
    l.conferido ? textos.lista.conferido : null,
    l.aConfirmar ? textos.lista.aConfirmar : null,
    l.pagoComReserva ? T.pagoComReserva : null,
  ].filter(Boolean);
  return (
    <section aria-label={L.regiao} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1 rounded-2xl bg-superficie p-4">
        <p className="text-sm text-texto-2">{T.tipos[l.tipo]}</p>
        <p className="break-words text-xl font-bold">{descricaoComParcela(l.estabelecimento, l.parcela)}</p>
        <Valor
          centavos={sinal ? -l.valor : l.valor}
          tamanho="heroi"
          sinal={l.tipo === 'RECEITA'}
          tom={l.tipo === 'RECEITA' ? 'ok' : 'neutro'}
        />
      </div>
      <dl className="m-0 overflow-hidden rounded-2xl bg-superficie">
        <Campo rotulo={T.data}>{formatarData(l.data)}</Campo>
        <Campo rotulo={L.competencia}>
          {formatarCompetenciaCurta(l.competencia)}
          {l.competenciaManual ? ` · ${T.competenciaManual.toLowerCase()}` : ''}
        </Campo>
        {l.meioPagamento && <Campo rotulo={T.meio}>{l.meioPagamento.nome}</Campo>}
        <Campo rotulo={T.quem}>{l.responsavel.nome}</Campo>
        {l.tipo === 'DESPESA' && <Campo rotulo={T.categoria}>{l.categoria?.nome ?? T.semCategoria}</Campo>}
        {l.divisao.length > 0 && (
          <Campo rotulo={L.divisao}>
            <ul className="m-0 list-none p-0">
              {l.divisao.map((p) => (
                <li key={p.responsavelId}>
                  {p.nome} · <Valor centavos={p.valor} tamanho="pequeno" />
                </li>
              ))}
            </ul>
          </Campo>
        )}
        {l.etiquetas.length > 0 && (
          <Campo rotulo={L.etiquetas}>{l.etiquetas.map((e) => `#${e.nome}`).join(' ')}</Campo>
        )}
        {l.observacao && <Campo rotulo={T.observacao}>{l.observacao}</Campo>}
        {situacoes.length > 0 && (
          <Campo rotulo={L.situacao}>
            <span className="inline-flex items-center gap-1">
              {l.conferido && <Icone nome="check" className="size-4 text-ok-texto" />}
              {situacoes.join(' · ')}
            </span>
          </Campo>
        )}
        <Campo rotulo={L.origem}>{l.origem === 'AGENTE' ? L.origemAgente : L.origemApp}</Campo>
      </dl>
    </section>
  );
}
