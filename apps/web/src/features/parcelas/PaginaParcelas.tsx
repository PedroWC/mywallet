import {
  bufferDeCentavos,
  formatarCompetenciaCurta,
  type ParcelamentoDto,
  parcelamentoAtualizacaoSchema,
  parseValorBRL,
} from '@extrato/shared';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useSearchParams } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { BarraProporcao } from '../../components/BarraProporcao';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PERIGO, BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { mensagemDoErro } from '../../lib/erros';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import { useCategorias, useResponsaveis } from '../cadastros/api';
import {
  useAtualizarParcelamento,
  useCancelarParcelamento,
  useParcelamento,
  useParcelamentos,
  useParcelasAVencer,
} from './api';
import { ProjecaoDosMeses } from './ProjecaoDosMeses';

const T = textos.parcelas;

interface CamposEdicao {
  valor: string;
  responsavelId: string;
  categoriaId: string;
}

function FormEdicao({ item, aoConcluir }: { item: ParcelamentoDto; aoConcluir(): void }) {
  const responsaveis = useResponsaveis(false);
  const categorias = useCategorias(false);
  // Só monta o formulário com as listas carregadas, para os selects nascerem com o valor do registro.
  if (responsaveis.isPending || categorias.isPending) {
    return (
      <p role="status" className="py-2">
        {textos.estado.carregando}
      </p>
    );
  }
  return (
    <CorpoEdicao
      item={item}
      aoConcluir={aoConcluir}
      responsaveis={responsaveis.data?.itens ?? []}
      categorias={categorias.data?.itens ?? []}
    />
  );
}

function CorpoEdicao({
  item,
  aoConcluir,
  responsaveis,
  categorias,
}: {
  item: ParcelamentoDto;
  aoConcluir(): void;
  responsaveis: { id: number; nome: string }[];
  categorias: { id: number; nome: string }[];
}) {
  const atualizar = useAtualizarParcelamento();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<CamposEdicao>({
    defaultValues: {
      valor: bufferDeCentavos(item.valorParcela),
      responsavelId: String(item.responsavel.id),
      categoriaId: item.categoria ? String(item.categoria.id) : '',
    },
  });

  // Reaplica os valores do registro com as opções já no DOM: o select exibe o que será enviado.
  // biome-ignore lint/correctness/useExhaustiveDependencies: só na montagem
  useEffect(() => {
    setValue('responsavelId', String(item.responsavel.id));
    setValue('categoriaId', item.categoria ? String(item.categoria.id) : '');
  }, []);

  async function enviar(d: CamposEdicao) {
    setMensagem(null);
    const corpo = {
      valorParcela: parseValorBRL(d.valor) ?? 0,
      responsavelId: Number(d.responsavelId),
      categoriaId: d.categoriaId === '' ? null : Number(d.categoriaId),
    };
    if (!(corpo.valorParcela > 0) || !parcelamentoAtualizacaoSchema.safeParse(corpo).success) {
      setError('valor', { type: 'validate', message: textos.lancamento.valorObrigatorio });
      return;
    }
    try {
      await atualizar.mutateAsync({ id: item.id, corpo });
      aoConcluir();
    } catch (e) {
      setMensagem(mensagemDoErro(e));
    }
  }

  // Responsável/categoria hoje inativos entram como opção extra, marcados.
  const respExtra = responsaveis.some((r) => r.id === item.responsavel.id) ? null : item.responsavel;
  const catExtra =
    item.categoria && !categorias.some((c) => c.id === item.categoria?.id) ? item.categoria : null;

  return (
    <form noValidate onSubmit={handleSubmit(enviar)} className="flex flex-col gap-3 py-2">
      <p className="text-sm text-texto-2">{T.soFuturas}</p>
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <CampoTexto
        rotulo={T.valorParcela}
        inputMode="decimal"
        autoComplete="off"
        erro={errors.valor?.message}
        {...register('valor')}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={`parcelamento-${item.id}-quem`} className="text-sm font-medium">
          {textos.lancamento.quem}
        </label>
        <select id={`parcelamento-${item.id}-quem`} className={CLASSE_SELECT} {...register('responsavelId')}>
          {responsaveis.map((r) => (
            <option key={r.id} value={r.id}>
              {r.nome}
            </option>
          ))}
          {respExtra && <option value={respExtra.id}>{textos.lista.opcaoInativa(respExtra.nome)}</option>}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`parcelamento-${item.id}-categoria`} className="text-sm font-medium">
          {textos.lancamento.categoria}
        </label>
        <select
          id={`parcelamento-${item.id}-categoria`}
          className={CLASSE_SELECT}
          {...register('categoriaId')}
        >
          <option value="">{textos.lancamento.semCategoria}</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
          {catExtra && <option value={catExtra.id}>{textos.lista.opcaoInativa(catExtra.nome)}</option>}
        </select>
      </div>
      <div className="flex gap-2">
        <button type="submit" className={BOTAO_PRIMARIO} disabled={atualizar.isPending}>
          {textos.cadastros.salvar}
        </button>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={aoConcluir}>
          {textos.cadastros.cancelar}
        </button>
      </div>
    </form>
  );
}

const idBotao = (id: number) => `parcelamento-${id}-botao`;

function Detalhe({ resumo }: { resumo: ParcelamentoDto }) {
  const formatarBRL = useFormatarBRL();
  const consulta = useParcelamento(resumo.id);
  const cancelar = useCancelarParcelamento();
  const [painel, setPainel] = useState<'editar' | 'cancelar' | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);

  function fechar() {
    setPainel(null);
    document.getElementById(idBotao(resumo.id))?.focus();
  }

  async function confirmarCancelamento() {
    setMensagem(null);
    try {
      await cancelar.mutateAsync(resumo.id);
      fechar();
    } catch (e) {
      setMensagem(mensagemDoErro(e));
    }
  }

  return (
    <div className="flex flex-col gap-2 pb-3">
      <EstadoConsulta
        consulta={{
          isPending: consulta.isPending,
          isError: consulta.isError,
          refetch: consulta.refetch,
          data: consulta.data?.parcelas,
        }}
        vazio={{ mensagem: T.semParcelas }}
      >
        <ul aria-label={T.detalheDe(resumo.estabelecimento)} className="tabular-nums">
          {consulta.data?.parcelas.map((p) => (
            <li key={p.id} className="min-h-11 py-2">
              {`${p.parcela?.numero}/${p.parcela?.total} · ${formatarCompetenciaCurta(p.competencia)} · ${formatarBRL(p.valor)}${p.conferido ? ` · ${textos.lista.conferido}` : ''}`}
            </li>
          ))}
        </ul>
      </EstadoConsulta>
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      {!resumo.cancelado && painel === null && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setPainel('editar')}>
            {T.editar}
          </button>
          <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setPainel('cancelar')}>
            {T.cancelar}
          </button>
        </div>
      )}
      {painel === 'editar' && <FormEdicao item={resumo} aoConcluir={fechar} />}
      {painel === 'cancelar' && (
        <div className="flex flex-col gap-2">
          <p>{T.confirmarCancelamento}</p>
          <div className="flex gap-2">
            <button
              type="button"
              className={BOTAO_PERIGO}
              disabled={cancelar.isPending}
              onClick={() => void confirmarCancelamento()}
            >
              {T.confirmarAcao}
            </button>
            <button type="button" className={BOTAO_SECUNDARIO} onClick={fechar}>
              {T.voltar}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ItemParcelamento({
  p,
  aberto,
  alternar,
}: {
  p: ParcelamentoDto;
  aberto: boolean;
  alternar(): void;
}) {
  const formatarBRL = useFormatarBRL();
  const idDetalhe = `parcelamento-${p.id}-detalhe`;
  return (
    <li>
      <button
        type="button"
        id={idBotao(p.id)}
        aria-expanded={aberto}
        aria-controls={idDetalhe}
        onClick={alternar}
        className="flex min-h-11 w-full flex-col items-start gap-1 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <span className="flex w-full flex-wrap items-center gap-2">
          <span className="font-medium">{p.estabelecimento}</span>
          {p.cancelado && (
            <span className="rounded-full border border-linha px-2 text-sm text-texto-2">{T.cancelado}</span>
          )}
        </span>
        <span className="text-sm text-texto-2">
          {T.parcelaVezes(formatarBRL(p.valorParcela), p.totalParcelas)}
        </span>
        {!p.cancelado && (
          <>
            <span className="text-sm text-texto-2">
              {T.restam(p.parcelasRestantes, formatarBRL(p.valorRestante))}
            </span>
            <span className="flex w-full flex-col gap-1">
              <span className="text-sm text-texto-2">
                {T.progresso(p.totalParcelas - p.parcelasRestantes, p.totalParcelas)}
              </span>
              <BarraProporcao
                total={p.totalParcelas}
                partes={[{ valor: p.totalParcelas - p.parcelasRestantes, tom: 'ok' }]}
              />
            </span>
          </>
        )}
      </button>
      <div id={idDetalhe} hidden={!aberto}>
        {aberto && <Detalhe resumo={p} />}
      </div>
    </li>
  );
}

/** S-09: parcelamentos, a vencer por mês e detalhe (HU-15, HU-16). */
export function PaginaParcelas() {
  const formatarBRL = useFormatarBRL();
  const lista = useParcelamentos();
  const aVencer = useParcelasAVencer();
  const [params] = useSearchParams();
  const idInicial = Number(params.get('id'));
  const [abertos, setAbertos] = useState<Set<number>>(
    () => new Set(Number.isInteger(idInicial) && idInicial > 0 ? [idInicial] : []),
  );

  function alternar(id: number) {
    setAbertos((atual) => {
      const novo = new Set(atual);
      if (!novo.delete(id)) novo.add(id);
      return novo;
    });
  }

  const meses = aVencer.data?.itens ?? [];
  return (
    <section className="flex flex-col gap-4">
      <h1>{T.titulo}</h1>
      <section aria-labelledby="parcelas-a-vencer" className="flex flex-col gap-1">
        <h2 id="parcelas-a-vencer" className="text-xl font-bold">
          {T.aVencer}
        </h2>
        <EstadoConsulta consulta={aVencer} vazio={{ mensagem: T.aVencerVazio }}>
          <ul>
            {meses.map((m) => (
              <li key={m.competencia} className="min-h-11 py-2 tabular-nums">
                {T.aVencerLinha(formatarCompetenciaCurta(m.competencia), m.quantidade, formatarBRL(m.total))}
              </li>
            ))}
          </ul>
        </EstadoConsulta>
      </section>
      <ProjecaoDosMeses />
      <EstadoConsulta consulta={lista} vazio={{ mensagem: T.vazio }}>
        <ul className="divide-y divide-linha">
          {lista.data?.itens.map((p) => (
            <ItemParcelamento key={p.id} p={p} aberto={abertos.has(p.id)} alternar={() => alternar(p.id)} />
          ))}
        </ul>
      </EstadoConsulta>
    </section>
  );
}
