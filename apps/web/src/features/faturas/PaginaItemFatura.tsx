import { descricaoComParcela } from '@extrato/shared';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useFolhaLancamento } from '../../app/provedores';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { formatarData } from '../../lib/formatadores';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import { useCandidatos, useConferencia, useResolverItem } from './api';
import { paraFolha } from './PaginaConferencia';
import {
  acoesValidas,
  camposDeAjuste,
  ddmm,
  ICONE_STATUS_ITEM,
  ROTULO_STATUS_FATURA,
  ROTULO_STATUS_ITEM,
} from './rotulos';

const T = textos.conferencia;

/** S-13: ações sobre um item da fatura (HU-20). */
export function PaginaItemFatura() {
  const formatarBRL = useFormatarBRL();
  const params = useParams();
  const faturaId = Number(params.id);
  const itemId = Number(params.itemId);
  const navegar = useNavigate();
  const consulta = useConferencia(faturaId);
  const resolver = useResolverItem(faturaId);
  const { abrir } = useFolhaLancamento();
  const [escolhendo, setEscolhendo] = useState(false);
  const [nota, setNota] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const candidatos = useCandidatos(faturaId, itemId, escolhendo);

  const item = consulta.data?.itens.find((i) => i.id === itemId);
  const voltar = () => navegar(`/faturas/${faturaId}`, { state: { focoItem: itemId } });

  async function agir(corpo: Record<string, unknown>) {
    setErro(null);
    try {
      await resolver.mutateAsync({ itemId, corpo });
      voltar();
    } catch (e) {
      setErro(mensagemDoErro(e));
    }
  }

  const conferencia = consulta.data;
  const somenteLeitura = conferencia?.fatura.status === 'FECHADA';
  const acoes =
    item && !somenteLeitura ? acoesValidas(item.status, item.lancamento !== null, item.decisaoUsuario) : [];
  const tem = (a: (typeof acoes)[number]) => acoes.includes(a);
  const ocupado = resolver.isPending;

  if (
    !Number.isInteger(faturaId) ||
    !Number.isInteger(itemId) ||
    (consulta.error instanceof ErroApi && consulta.error.status === 404)
  ) {
    return (
      <section className="flex flex-col gap-3">
        <Aviso tom="erro">{T.naoEncontrada}</Aviso>
        <Link to="/faturas" className={LINK}>
          {T.voltarFaturas}
        </Link>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4">
      <Link to={`/faturas/${faturaId}`} className={`${LINK} self-start`}>
        <span aria-hidden="true">‹ </span>
        {T.voltarConferencia}
      </Link>
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.naoEncontrada }}>
        {conferencia && !item && <Aviso tom="erro">{T.itemNaoEncontrado}</Aviso>}
        {conferencia && item && (
          <>
            <h1>{descricaoComParcela(item.descricao, item.parcela)}</h1>
            <p className="flex w-fit items-center gap-1 rounded-full bg-fundo px-3 py-1 font-medium">
              <span aria-hidden="true">{ICONE_STATUS_ITEM[item.status]}</span>
              {ROTULO_STATUS_ITEM[item.status]}
            </p>
            {item.nota && <p className="text-sm">{`${T.nota}: ${item.nota}`}</p>}
            <div className="grid grid-cols-2 gap-3">
              <div className="flex min-w-0 flex-col gap-1 rounded-2xl bg-superficie p-3">
                <h2 className="text-sm font-semibold text-texto-2">{T.naFatura}</h2>
                <p className="break-words font-medium">{formatarBRL(item.valor)}</p>
                <p className="text-sm">
                  {formatarData(item.data)}
                  {item.valor < 0 && ` · ${T.credito}`}
                </p>
              </div>
              <div className="flex min-w-0 flex-col gap-1 rounded-2xl bg-superficie p-3">
                <h2 className="text-sm font-semibold text-texto-2">{T.noApp}</h2>
                {item.lancamento ? (
                  <>
                    <p className="break-words font-medium">{formatarBRL(item.lancamento.valor)}</p>
                    <p className="break-words text-sm">
                      {descricaoComParcela(item.lancamento.estabelecimento, item.lancamento.parcela)}
                    </p>
                  </>
                ) : (
                  <p className="text-sm">{T.semLancamento}</p>
                )}
              </div>
            </div>
            {item.status === 'DIVERGENTE' && item.diferencaValor !== null && (
              <p className="text-sm">{T.diferencaDe(formatarBRL(Math.abs(item.diferencaValor)))}</p>
            )}
            {somenteLeitura && <p className="text-sm font-medium">{ROTULO_STATUS_FATURA.FECHADA}</p>}
            {erro && <Aviso tom="erro">{erro}</Aviso>}
            {acoes.length > 0 && (
              <div className="flex flex-col items-start gap-3">
                {tem('CONFIRMAR') && (
                  <button
                    type="button"
                    className={BOTAO_PRIMARIO}
                    disabled={ocupado}
                    onClick={() => void agir({ acao: 'CONFIRMAR' })}
                  >
                    {T.confirmar}
                  </button>
                )}
                {tem('AJUSTAR') && (
                  <button
                    type="button"
                    className={BOTAO_PRIMARIO}
                    disabled={ocupado}
                    onClick={() => void agir({ acao: 'AJUSTAR', campos: camposDeAjuste(item) })}
                  >
                    {T.ajustar}
                  </button>
                )}
                {tem('CRIAR_LANCAMENTO') && (
                  <button
                    type="button"
                    className={BOTAO_PRIMARIO}
                    disabled={ocupado}
                    onClick={() => abrir({ itemFatura: paraFolha(faturaId, item), aoConcluir: voltar })}
                  >
                    {item.status === 'DUPLICADO' ? T.compraRepetida : T.criar}
                  </button>
                )}
                {item.status === 'DUPLICADO' && (
                  <button
                    type="button"
                    className={BOTAO_SECUNDARIO}
                    disabled={ocupado}
                    onClick={() => void agir({ acao: 'IGNORAR', nota: T.cobrancaDuplicada })}
                  >
                    {T.cobrancaDuplicada}
                  </button>
                )}
                {tem('VINCULAR') && (
                  <button
                    type="button"
                    aria-expanded={escolhendo}
                    className={BOTAO_SECUNDARIO}
                    onClick={() => setEscolhendo((e) => !e)}
                  >
                    {T.vincular}
                  </button>
                )}
                {escolhendo && (
                  <div className="w-full">
                    <EstadoConsulta consulta={candidatos} vazio={{ mensagem: T.semCandidatos }}>
                      <ul className="flex flex-col gap-2">
                        {(candidatos.data?.itens ?? []).map((c) => (
                          <li key={c.id}>
                            <button
                              type="button"
                              disabled={ocupado}
                              className={`${BOTAO_SECUNDARIO} w-full text-left`}
                              onClick={() => void agir({ acao: 'VINCULAR', lancamentoId: c.id })}
                            >
                              {`${c.estabelecimento} · ${ddmm(c.data)} · ${formatarBRL(c.valor)}`}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </EstadoConsulta>
                  </div>
                )}
                {tem('IGNORAR') && (
                  <div className="flex w-full flex-col gap-2">
                    <CampoTexto
                      rotulo={T.notaOpcional}
                      value={nota}
                      maxLength={300}
                      onChange={(e) => setNota(e.target.value)}
                    />
                    <button
                      type="button"
                      className={`${BOTAO_SECUNDARIO} self-start`}
                      disabled={ocupado}
                      onClick={() =>
                        void agir(nota.trim() ? { acao: 'IGNORAR', nota: nota.trim() } : { acao: 'IGNORAR' })
                      }
                    >
                      {T.ignorar}
                    </button>
                  </div>
                )}
                {tem('DESFAZER') && (
                  <button
                    type="button"
                    className={BOTAO_SECUNDARIO}
                    disabled={ocupado}
                    onClick={() => void agir({ acao: 'DESFAZER' })}
                  >
                    {T.desfazer}
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </EstadoConsulta>
    </section>
  );
}
