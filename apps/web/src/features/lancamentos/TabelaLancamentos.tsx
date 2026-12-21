import {
  descricaoComParcela,
  type LancamentoDto,
  parseValorBRL,
  redistribuirProporcional,
} from '@extrato/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFolhaLancamento } from '../../app/provedores';
import { BOTAO_SECUNDARIO, SUPERFICIE } from '../../components/classes';
import { Icone } from '../../components/Icone';
import { Valor } from '../../components/Valor';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { formatarData } from '../../lib/formatadores';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import { useCategorias, useMeios, useResponsaveis } from '../cadastros/api';
import { type CorpoLancamento, useAtualizarLancamento } from './api';
import { CelulaEditavel, type OpcaoCelula } from './CelulaEditavel';
import { ConfirmarExclusao } from './ConfirmarExclusao';

const T = textos.lista;
const TT = T.tabela;
const COLUNAS = 8;

type Campo = 'estabelecimento' | 'valor' | 'data' | 'categoria' | 'meio' | 'responsavel';

/** PUT completo a partir do lançamento atual; omitidos competência e abastecimento (o servidor mantém). */
export function corpoDeEdicao(l: LancamentoDto, campo: Campo, texto: string): CorpoLancamento | string {
  const corpo: CorpoLancamento = {
    tipo: l.tipo,
    valor: l.valor,
    estabelecimento: l.estabelecimento,
    data: l.data,
    meioPagamentoId: l.meioPagamento?.id ?? null,
    responsavelId: l.responsavel.id,
    categoriaId: l.categoria?.id ?? null,
    observacao: l.observacao,
    pagoComReserva: l.pagoComReserva,
    confirmarDuplicidade: false,
  };
  if (campo === 'estabelecimento') {
    if (texto.trim() === '') return textos.lancamento.estabelecimentoObrigatorio;
    corpo.estabelecimento = texto.trim();
  } else if (campo === 'valor') {
    const c = parseValorBRL(texto);
    if (c === null || c <= 0) return textos.lancamento.valorObrigatorio;
    corpo.valor = c;
    // T2-O3 #10: lançamento dividido acompanha o novo valor na mesma proporção (RN-DIV-04).
    if ((l.divisao ?? []).length > 0)
      corpo.divisao = redistribuirProporcional(
        l.divisao.map((d) => ({ responsavelId: d.responsavelId, valor: d.valor })),
        c,
      );
  } else if (campo === 'data') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return textos.lancamento.dataObrigatoria;
    corpo.data = texto;
  } else if (campo === 'categoria') {
    // RN-VEI-02: trocar a categoria sem decidir o que fazer com o abastecimento o deixaria órfão.
    if (l.abastecimento && Number(texto) !== l.categoria?.id)
      return textos.lancamento.categoriaComAbastecimento;
    corpo.categoriaId = texto === '' ? null : Number(texto);
  } else if (campo === 'meio') corpo.meioPagamentoId = Number(texto);
  else corpo.responsavelId = Number(texto);
  return corpo;
}

const sinal = (l: LancamentoDto) => l.tipo === 'DESPESA' || l.tipo === 'APORTE_RESERVA';
const NOME_CAMPO: Record<Campo, string> = {
  estabelecimento: T.tabela.colunas.descricao.toLowerCase(),
  valor: T.tabela.colunas.valor.toLowerCase(),
  data: T.tabela.colunas.data.toLowerCase(),
  categoria: T.tabela.colunas.categoria.toLowerCase(),
  meio: T.tabela.colunas.meio.toLowerCase(),
  responsavel: T.tabela.colunas.responsavel.toLowerCase(),
};

function Situacao({ l }: { l: LancamentoDto }) {
  return (
    <span className="flex items-center gap-1 text-xs text-texto-2">
      {l.conferido && (
        <>
          <Icone nome="check" className="size-4 text-ok-texto" />
          <span className="sr-only">{T.conferido}</span>
        </>
      )}
      {l.emFaturaFechada && (
        <>
          <Icone nome="cadeado" className="size-4" />
          <span className="sr-only">{textos.lancamento.emFaturaFechada}</span>
        </>
      )}
      {l.aConfirmar && (
        <span className="inline-flex items-center gap-1 rounded-full bg-alerta-suave px-2 py-0.5 font-medium text-alerta-texto">
          <Icone nome="relogio" className="size-3.5" />
          {T.aConfirmar}
        </span>
      )}
    </span>
  );
}

function Detalhe({
  l,
  historico,
  onFechar,
}: {
  l: LancamentoDto | undefined;
  historico: string[];
  onFechar(): void;
}) {
  const formatarBRL = useFormatarBRL();
  const { abrir } = useFolhaLancamento();
  const [excluindo, setExcluindo] = useState(false);
  return (
    <aside aria-label={TT.detalheAoLado} className={`${SUPERFICIE} flex w-80 shrink-0 flex-col gap-3 p-4`}>
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold">{T.detalhe}</h2>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={onFechar}>
          {TT.fecharDetalhe}
        </button>
      </div>
      {l ? (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-texto-2">{TT.colunas.descricao}</dt>
            <dd>{descricaoComParcela(l.estabelecimento, l.parcela)}</dd>
            <dt className="text-texto-2">{TT.colunas.data}</dt>
            <dd>{formatarData(l.data)}</dd>
            <dt className="text-texto-2">{TT.colunas.valor}</dt>
            <dd className="font-mono tabular-nums">{formatarBRL(l.valor)}</dd>
            <dt className="text-texto-2">{TT.colunas.categoria}</dt>
            <dd>{l.categoria?.nome ?? TT.semCategoria}</dd>
            <dt className="text-texto-2">{TT.colunas.meio}</dt>
            <dd>{l.meioPagamento?.nome ?? '—'}</dd>
            <dt className="text-texto-2">{TT.colunas.responsavel}</dt>
            <dd>{l.responsavel.nome}</dd>
            {l.observacao && (
              <>
                <dt className="text-texto-2">{TT.observacao}</dt>
                <dd>{l.observacao}</dd>
              </>
            )}
          </dl>
          <div className="flex flex-wrap gap-2">
            <Link to={`/lancamentos/${l.id}`} className={`${BOTAO_SECUNDARIO} inline-flex items-center`}>
              {TT.formularioCompleto}
            </Link>
            <button type="button" className={BOTAO_SECUNDARIO} onClick={() => abrir({ duplicarDe: l })}>
              {T.duplicar}
            </button>
            {l.tipo === 'DESPESA' && (
              <button type="button" className={BOTAO_SECUNDARIO} onClick={() => abrir({ estornarDe: l })}>
                {T.estornar}
              </button>
            )}
            {!l.emFaturaFechada && !excluindo && (
              <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setExcluindo(true)}>
                {T.excluir}
              </button>
            )}
          </div>
          {excluindo && (
            <ConfirmarExclusao id={l.id} onExcluido={onFechar} onCancelar={() => setExcluindo(false)} />
          )}
        </>
      ) : (
        <p className="text-texto-2">{TT.escolhaUmaLinha}</p>
      )}
      <section aria-labelledby="alteracoes-sessao" className="flex flex-col gap-1">
        <h3 id="alteracoes-sessao" className="text-sm font-semibold">
          {TT.alteracoes}
        </h3>
        {historico.length === 0 ? (
          <p className="text-sm text-texto-2">{TT.semAlteracoes}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {historico.map((h, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: histórico só cresce; a posição é a identidade.
              <li key={i}>{h}</li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}

/**
 * 9b, opção A: no computador a lista vira uma tabela com edição direta nas células.
 * Cada célula grava sozinha pelo `PUT /lancamentos/:id`; regra de fatura fechada e competência
 * ficam no servidor (CA-07). Parcela e fixo só mudam descrição, categoria e responsável aqui (Q-4).
 */
export function TabelaLancamentos({ itens }: { itens: LancamentoDto[] }) {
  const atualizar = useAtualizarLancamento();
  const categorias = useCategorias(false).data?.itens ?? [];
  const meios = useMeios(false).data?.itens ?? [];
  const responsaveis = useResponsaveis(false).data?.itens ?? [];
  const [ativo, setAtivo] = useState<number | null>(null);
  const [detalhe, setDetalhe] = useState(false);
  const [excluindo, setExcluindo] = useState<number | null>(null);
  const [historico, setHistorico] = useState<string[]>([]);

  async function gravar(l: LancamentoDto, campo: Campo, texto: string): Promise<string | null> {
    const corpo = corpoDeEdicao(l, campo, texto);
    if (typeof corpo === 'string') return corpo;
    try {
      await atualizar.mutateAsync({ id: l.id, corpo });
      setHistorico((h) => [TT.alterado(NOME_CAMPO[campo], l.estabelecimento), ...h].slice(0, 20));
      return null;
    } catch (e) {
      if (e instanceof ErroApi) return e.erros[0]?.mensagem ?? e.detail;
      return mensagemDoErro(e);
    }
  }

  function opcoes(
    lista: { id: number; nome: string }[],
    atual: { id: number; nome: string } | null,
    vazio?: string,
  ): OpcaoCelula[] {
    const base = lista.map((i) => ({ valor: String(i.id), rotulo: i.nome }));
    if (atual && !lista.some((i) => i.id === atual.id))
      base.push({ valor: String(atual.id), rotulo: atual.nome });
    return vazio === undefined ? base : [{ valor: '', rotulo: vazio }, ...base];
  }

  const linhaAtiva = itens.find((l) => l.id === ativo);

  return (
    <div className="flex items-start gap-4">
      <div className={`${SUPERFICIE} relative min-w-0 flex-1 overflow-x-auto`}>
        <div className="flex justify-end px-3 pt-3">
          <button
            type="button"
            className={BOTAO_SECUNDARIO}
            aria-pressed={detalhe}
            onClick={() => setDetalhe((v) => !v)}
          >
            {TT.detalheAoLado}
          </button>
        </div>
        <table className={`w-full border-collapse text-sm ${detalhe ? '' : 'min-w-[56rem]'}`}>
          <caption className="sr-only">{TT.legenda}</caption>
          <thead>
            <tr className="text-left text-texto-2">
              <th scope="col" className="px-3 py-2 font-medium">
                {TT.colunas.data}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {TT.colunas.descricao}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {TT.colunas.categoria}
              </th>
              {!detalhe && (
                <th scope="col" className="px-3 py-2 font-medium">
                  {TT.colunas.meio}
                </th>
              )}
              {!detalhe && (
                <th scope="col" className="px-3 py-2 font-medium">
                  {TT.colunas.responsavel}
                </th>
              )}
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {TT.colunas.valor}
              </th>
              {!detalhe && (
                <th scope="col" className="px-3 py-2 font-medium">
                  {TT.colunas.situacao}
                </th>
              )}
              <th scope="col" className="px-3 py-2 font-medium">
                {TT.colunas.acoes}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-linha">
            {itens.flatMap((l, i) => {
              const simples = l.parcela === null && l.recorrenciaId === null;
              const nome = l.estabelecimento;
              const celula = (
                coluna: Campo,
                exibicao: React.ReactNode,
                inicial: string,
                tipo: 'texto' | 'valor' | 'data' | 'selecao',
                extra: { opcoes?: OpcaoCelula[]; direita?: boolean; editavel?: boolean } = {},
              ) => (
                <CelulaEditavel
                  campo={NOME_CAMPO[coluna]}
                  descricao={nome}
                  exibicao={exibicao}
                  inicial={inicial}
                  tipo={tipo}
                  {...(extra.opcoes ? { opcoes: extra.opcoes } : {})}
                  editavel={extra.editavel ?? true}
                  alinharADireita={extra.direita ?? false}
                  coluna={coluna}
                  linha={i}
                  onSalvar={(texto) => gravar(l, coluna, texto)}
                />
              );
              const linha = (
                <tr
                  key={l.id}
                  aria-selected={ativo === l.id}
                  onFocusCapture={() => setAtivo(l.id)}
                  onClick={() => setAtivo(l.id)}
                  className={ativo === l.id ? 'bg-fundo' : undefined}
                >
                  <td className="px-3 py-1 tabular-nums">
                    {celula('data', formatarData(l.data), l.data, 'data', { editavel: simples })}
                  </td>
                  <td className="px-3 py-1">
                    {celula(
                      'estabelecimento',
                      descricaoComParcela(l.estabelecimento, l.parcela),
                      l.estabelecimento,
                      'texto',
                    )}
                  </td>
                  <td className="px-3 py-1">
                    {celula(
                      'categoria',
                      l.categoria?.nome ?? TT.semCategoria,
                      l.categoria ? String(l.categoria.id) : '',
                      'selecao',
                      {
                        opcoes: opcoes(categorias, l.categoria, TT.semCategoria),
                      },
                    )}
                  </td>
                  {!detalhe && (
                    <td className="px-3 py-1">
                      {l.meioPagamento
                        ? celula('meio', l.meioPagamento.nome, String(l.meioPagamento.id), 'selecao', {
                            opcoes: opcoes(meios, l.meioPagamento),
                            editavel: simples,
                          })
                        : '—'}
                    </td>
                  )}
                  {!detalhe && (
                    <td className="px-3 py-1">
                      {celula('responsavel', l.responsavel.nome, String(l.responsavel.id), 'selecao', {
                        opcoes: opcoes(responsaveis, l.responsavel),
                      })}
                    </td>
                  )}
                  <td className="px-3 py-1">
                    {celula(
                      'valor',
                      <Valor
                        centavos={sinal(l) ? -l.valor : l.valor}
                        sinal={l.tipo === 'RECEITA'}
                        tom={l.tipo === 'RECEITA' ? 'ok' : 'neutro'}
                        className="font-semibold"
                      />,
                      (l.valor / 100).toFixed(2).replace('.', ','),
                      'valor',
                      { direita: true, editavel: simples },
                    )}
                  </td>
                  {!detalhe && (
                    <td className="px-3 py-1">
                      <Situacao l={l} />
                    </td>
                  )}
                  <td className="px-3 py-1">
                    <div className="flex gap-1">
                      <Link
                        to={`/lancamentos/${l.id}`}
                        aria-label={`${TT.formularioCompleto}: ${nome}`}
                        className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-texto-2 hover:bg-fundo"
                      >
                        <Icone nome="mais" className="size-5" />
                      </Link>
                      {!l.emFaturaFechada && (
                        <button
                          type="button"
                          aria-label={`${T.excluir}: ${nome}`}
                          onClick={() => setExcluindo(l.id)}
                          className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-texto-2 hover:bg-fundo"
                        >
                          <Icone nome="fechar" className="size-5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
              return excluindo === l.id
                ? [
                    linha,
                    <tr key={`${l.id}-excluir`}>
                      <td colSpan={detalhe ? COLUNAS - 3 : COLUNAS} className="px-3">
                        <ConfirmarExclusao
                          id={l.id}
                          onExcluido={() => setExcluindo(null)}
                          onCancelar={() => setExcluindo(null)}
                        />
                      </td>
                    </tr>,
                  ]
                : [linha];
            })}
          </tbody>
        </table>
        {itens.some((l) => l.parcela || l.recorrenciaId) && (
          <p className="px-3 pb-3 text-sm text-texto-2">{TT.soNoFormulario}</p>
        )}
      </div>
      {detalhe && <Detalhe l={linhaAtiva} historico={historico} onFechar={() => setDetalhe(false)} />}
    </div>
  );
}
