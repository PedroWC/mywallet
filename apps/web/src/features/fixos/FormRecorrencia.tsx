import {
  bufferDeCentavos,
  type CategoriaDto,
  type MeioPagamentoDto,
  type PadroesLancamentoDto,
  parseValorBRL,
  type RecorrenciaDto,
  type ResponsavelDto,
  recorrenciaEntradaSchema,
  type SugestaoDeFixoDto,
  type TipoRecorrencia,
} from '@extrato/shared';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { CLASSE_SELECT } from '../../components/classes';
import { SeletorDeMes } from '../../components/SeletorDeMes';
import { SeletorDeOpcoes } from '../../components/SeletorDeOpcoes';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useCategorias, useMeios, useResponsaveis } from '../cadastros/api';
import { usePreferencias } from '../configuracoes/api';
import { usePadroes } from '../lancamentos/api';
import { type CorpoRecorrencia, useAtualizarRecorrencia, useCriarRecorrencia } from './api';

const T = textos.fixos;
const TIPOS: TipoRecorrencia[] = ['DESPESA', 'RECEITA', 'APORTE_RESERVA'];

interface Campos {
  descricao: string;
  tipo: TipoRecorrencia;
  valor: string;
  valorVariavel: boolean;
  diaMes: string;
  meioPagamentoId: string;
  responsavelId: string;
  categoriaId: string;
  inicioCompetencia: string;
}

type CampoComErro = 'descricao' | 'valor' | 'diaMes' | 'inicioCompetencia';
const CAMPOS_DO_SERVIDOR = ['descricao', 'diaMes', 'inicioCompetencia'] as const;
const DO_ESQUEMA: Record<string, CampoComErro> = {
  descricao: 'descricao',
  estabelecimento: 'descricao',
  valorPadrao: 'valor',
  diaMes: 'diaMes',
  inicioCompetencia: 'inicioCompetencia',
};

export interface FormRecorrenciaProps {
  item: RecorrenciaDto | null;
  /** #5: fixo novo já preenchido a partir de uma sugestão. */
  inicial?: SugestaoDeFixoDto | undefined;
  /** Mês atual (`AAAA-MM`) para sugerir o início de um fixo novo. */
  mesAtual?: string | undefined;
  aoConcluir(): void;
  /** `id` do `<form>`: o botão Salvar fica no rodapé da folha e aponta para ele. */
  idForm: string;
  aoPendente?(pendente: boolean): void;
}

/** S-08: formulário inline de fixo (HU-13). */
export function FormRecorrencia(props: FormRecorrenciaProps) {
  const meios = useMeios(false);
  const responsaveis = useResponsaveis(false);
  const categorias = useCategorias(false);
  const padroes = usePadroes();
  // As opções chegam de forma assíncrona: só monta o formulário com as listas carregadas,
  // para que os selects já nasçam com o valor do registro (e não mostrem outro item).
  if (meios.isPending || responsaveis.isPending || categorias.isPending || padroes.isPending) {
    return (
      <p role="status" className="py-2">
        {textos.estado.carregando}
      </p>
    );
  }
  return (
    <CorpoForm
      {...props}
      meios={meios.data?.itens ?? []}
      responsaveis={responsaveis.data?.itens ?? []}
      categorias={categorias.data?.itens ?? []}
      padroes={padroes.data}
    />
  );
}

interface CorpoProps extends FormRecorrenciaProps {
  meios: MeioPagamentoDto[];
  responsaveis: ResponsavelDto[];
  categorias: CategoriaDto[];
  padroes: PadroesLancamentoDto | undefined;
}

function CorpoForm({
  item,
  inicial,
  mesAtual,
  aoConcluir,
  idForm,
  aoPendente,
  meios,
  responsaveis,
  categorias,
  padroes,
}: CorpoProps) {
  const modoOrcamento = usePreferencias().data?.modoOrcamento === true;
  const criar = useCriarRecorrencia();
  const atualizar = useAtualizarRecorrencia();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    getValues,
    setValue,
    watch,
    formState: { errors },
  } = useForm<Campos>({
    defaultValues: {
      descricao: item?.descricao ?? inicial?.estabelecimento ?? '',
      tipo: item?.tipo ?? 'DESPESA',
      valor: item
        ? bufferDeCentavos(item.valorPadrao)
        : inicial
          ? bufferDeCentavos(inicial.valorMediano)
          : '',
      valorVariavel: item?.valorVariavel ?? false,
      diaMes: item ? String(item.diaMes) : inicial ? String(inicial.diaMes) : '',
      meioPagamentoId: item?.meioPagamento
        ? String(item.meioPagamento.id)
        : inicial
          ? String(inicial.meioPagamentoId)
          : '',
      responsavelId: item ? String(item.responsavel.id) : inicial ? String(inicial.responsavelId) : '',
      categoriaId: item?.categoria
        ? String(item.categoria.id)
        : inicial?.categoriaId
          ? String(inicial.categoriaId)
          : '',
      inicioCompetencia: item?.inicioCompetencia ?? mesAtual ?? '',
    },
  });

  // Reaplica os valores do registro depois que as opções estão no DOM: o select exibe o mesmo
  // item que o formulário vai enviar.
  // biome-ignore lint/correctness/useExhaustiveDependencies: só na montagem
  useEffect(() => {
    if (item) {
      setValue('meioPagamentoId', item.meioPagamento ? String(item.meioPagamento.id) : '');
      setValue('responsavelId', String(item.responsavel.id));
      setValue('categoriaId', item.categoria ? String(item.categoria.id) : '');
    } else if (inicial) {
      setValue('meioPagamentoId', String(inicial.meioPagamentoId));
      setValue('responsavelId', String(inicial.responsavelId));
      setValue('categoriaId', inicial.categoriaId ? String(inicial.categoriaId) : '');
    }
  }, []);

  // Selects só têm itens ativos; sem escolha prévia, usa o padrão do usuário (ou o primeiro).
  useEffect(() => {
    const preencher = (campo: 'meioPagamentoId' | 'responsavelId', ids: number[], padrao?: number | null) => {
      if (getValues(campo) !== '' || ids.length === 0) return;
      const id = padrao != null && ids.includes(padrao) ? padrao : ids[0];
      if (id !== undefined) setValue(campo, String(id));
    };
    preencher(
      'meioPagamentoId',
      meios.map((m) => m.id),
      padroes?.meioPagamentoId,
    );
    preencher(
      'responsavelId',
      responsaveis.map((r) => r.id),
      padroes?.responsavelId,
    );
  }, [meios, responsaveis, padroes, getValues, setValue]);

  // RN-LAN-12: o aporte não tem meio; aporte e receita não têm categoria.
  const tipoEscolhido = watch('tipo');
  const semMeio = tipoEscolhido === 'APORTE_RESERVA';
  const comCategoria = tipoEscolhido === 'DESPESA';

  async function enviar(d: Campos) {
    setMensagem(null);
    const dados = {
      descricao: d.descricao,
      tipo: d.tipo,
      valorPadrao: parseValorBRL(d.valor) ?? 0,
      valorVariavel: d.valorVariavel,
      diaMes: d.diaMes === '' ? Number.NaN : Number(d.diaMes),
      meioPagamentoId: d.tipo === 'APORTE_RESERVA' ? null : Number(d.meioPagamentoId),
      responsavelId: Number(d.responsavelId),
      categoriaId: d.tipo !== 'DESPESA' || d.categoriaId === '' ? null : Number(d.categoriaId),
      inicioCompetencia: d.inicioCompetencia,
    };
    const validado = recorrenciaEntradaSchema.safeParse(dados);
    if (!validado.success) {
      const vistos = new Set<CampoComErro>();
      for (const issue of validado.error.issues) {
        const campo = DO_ESQUEMA[String(issue.path[0])];
        if (campo && !vistos.has(campo)) {
          vistos.add(campo);
          setError(campo, { type: 'validate', message: issue.message });
        }
      }
      if (vistos.size === 0) setMensagem(textos.estado.erro);
      return;
    }
    // Estabelecimento próprio só segue se já divergia da descrição; senão a API usa a descrição.
    const corpo: CorpoRecorrencia = {
      ...dados,
      descricao: validado.data.descricao,
      ...(item && item.estabelecimento !== item.descricao ? { estabelecimento: item.estabelecimento } : {}),
    };
    try {
      if (item) await atualizar.mutateAsync({ id: item.id, corpo });
      else await criar.mutateAsync(corpo);
      aoConcluir();
    } catch (e) {
      if (!aplicarErrosDosCampos(e, setError, CAMPOS_DO_SERVIDOR)) setMensagem(mensagemDoErro(e));
    }
  }

  // O registro pode apontar para itens hoje inativos: entram como opção extra, marcados.
  const extra = <T extends { id: number; nome: string }>(
    ativos: (T & { ativo: boolean })[],
    atual: { id: number; nome: string } | null | undefined,
    completar: (a: { id: number; nome: string }) => T & { ativo: boolean },
  ) => (atual && !ativos.some((x) => x.id === atual.id) ? [...ativos, completar(atual)] : ativos);
  const opcoesMeio = extra(meios, item?.meioPagamento, (a) => ({ ...(a as MeioPagamentoDto), ativo: false }));
  const opcoesResponsavel = extra(responsaveis, item?.responsavel, (a) => ({
    ...(a as ResponsavelDto),
    ativo: false,
  }));
  const opcoesCategoria = extra(categorias, item?.categoria, (a) => ({
    ...(a as CategoriaDto),
    ativo: false,
  }));

  const ocupado = criar.isPending || atualizar.isPending;
  // biome-ignore lint/correctness/useExhaustiveDependencies: avisa só quando o estado muda
  useEffect(() => {
    aoPendente?.(ocupado);
  }, [ocupado]);
  const inicio = watch('inicioCompetencia');
  return (
    <form id={idForm} noValidate onSubmit={handleSubmit(enviar)} className="flex min-w-0 flex-col gap-3">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <CampoTexto rotulo={T.descricao} erro={errors.descricao?.message} {...register('descricao')} />
      <SeletorDeOpcoes
        rotulo={T.tipo}
        opcoes={TIPOS.map((t) => ({ id: t, rotulo: T.tipos[t] }))}
        valor={tipoEscolhido}
        onChange={(t) => setValue('tipo', t)}
      />
      <CampoTexto
        rotulo={T.valor}
        inputMode="decimal"
        autoComplete="off"
        erro={errors.valor?.message}
        {...register('valor')}
      />
      <label className="flex min-h-11 items-center gap-2 text-base">
        <input type="checkbox" className="size-5" {...register('valorVariavel')} />
        {T.valorVaria}
      </label>
      <CampoTexto
        rotulo={T.dia}
        type="number"
        inputMode="numeric"
        erro={errors.diaMes?.message}
        {...register('diaMes')}
      />
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{T.inicio}</span>
        <SeletorDeMes rotulo={T.inicio} valor={inicio} onChange={(v) => setValue('inicioCompetencia', v)} />
        {errors.inicioCompetencia?.message && (
          <p role="alert" className="text-sm text-perigo">
            {errors.inicioCompetencia.message}
          </p>
        )}
      </div>
      {!semMeio && (
        <div className="flex flex-col gap-1">
          <label htmlFor="fixo-meio" className="text-sm font-medium">
            {textos.lancamento.meio}
          </label>
          <select id="fixo-meio" className={CLASSE_SELECT} {...register('meioPagamentoId')}>
            {opcoesMeio.map((m) => (
              <option key={m.id} value={m.id}>
                {m.ativo ? m.nome : textos.lista.opcaoInativa(m.nome)}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor="fixo-quem" className="text-sm font-medium">
          {textos.lancamento.quem}
        </label>
        <select id="fixo-quem" className={CLASSE_SELECT} {...register('responsavelId')}>
          {opcoesResponsavel.map((r) => (
            <option key={r.id} value={r.id}>
              {r.ativo ? r.nome : textos.lista.opcaoInativa(r.nome)}
            </option>
          ))}
        </select>
      </div>
      {comCategoria && (
        <div className="flex flex-col gap-1">
          <label htmlFor="fixo-categoria" className="text-sm font-medium">
            {textos.lancamento.categoria}
          </label>
          <select id="fixo-categoria" className={CLASSE_SELECT} {...register('categoriaId')}>
            <option value="">{textos.lancamento.semCategoria}</option>
            {opcoesCategoria.map((c) => (
              <option key={c.id} value={c.id}>
                {c.ativo
                  ? modoOrcamento && c.grupoOrcamento
                    ? `${c.nome} · ${textos.cadastros.grupos[c.grupoOrcamento]}`
                    : c.nome
                  : textos.lista.opcaoInativa(c.nome)}
              </option>
            ))}
          </select>
        </div>
      )}
    </form>
  );
}
