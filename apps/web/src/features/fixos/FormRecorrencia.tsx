import {
  bufferDeCentavos,
  parseValorBRL,
  type RecorrenciaDto,
  recorrenciaEntradaSchema,
  type TipoRecorrencia,
} from '@extrato/shared';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT } from '../../components/classes';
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
  /** Mês atual (`AAAA-MM`) para sugerir o início de um fixo novo. */
  mesAtual?: string | undefined;
  aoConcluir(): void;
}

/** S-08: formulário inline de fixo (HU-13). */
export function FormRecorrencia({ item, mesAtual, aoConcluir }: FormRecorrenciaProps) {
  const meios = useMeios(false).data?.itens ?? [];
  const responsaveis = useResponsaveis(false).data?.itens ?? [];
  const categorias = useCategorias(false).data?.itens ?? [];
  const padroes = usePadroes().data;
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
    formState: { errors },
  } = useForm<Campos>({
    defaultValues: {
      descricao: item?.descricao ?? '',
      tipo: item?.tipo ?? 'DESPESA',
      valor: item ? bufferDeCentavos(item.valorPadrao) : '',
      valorVariavel: item?.valorVariavel ?? false,
      diaMes: item ? String(item.diaMes) : '',
      meioPagamentoId: item ? String(item.meioPagamento.id) : '',
      responsavelId: item ? String(item.responsavel.id) : '',
      categoriaId: item?.categoria ? String(item.categoria.id) : '',
      inicioCompetencia: item?.inicioCompetencia ?? mesAtual ?? '',
    },
  });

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

  async function enviar(d: Campos) {
    setMensagem(null);
    const dados = {
      descricao: d.descricao,
      tipo: d.tipo,
      valorPadrao: parseValorBRL(d.valor) ?? 0,
      valorVariavel: d.valorVariavel,
      diaMes: d.diaMes === '' ? Number.NaN : Number(d.diaMes),
      meioPagamentoId: Number(d.meioPagamentoId),
      responsavelId: Number(d.responsavelId),
      categoriaId: d.categoriaId === '' ? null : Number(d.categoriaId),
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

  const ocupado = criar.isPending || atualizar.isPending;
  return (
    <form noValidate onSubmit={handleSubmit(enviar)} className="flex flex-col gap-3 py-2">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <CampoTexto rotulo={T.descricao} erro={errors.descricao?.message} {...register('descricao')} />
      <div className="flex flex-col gap-1">
        <label htmlFor="fixo-tipo" className="text-sm font-medium">
          {T.tipo}
        </label>
        <select id="fixo-tipo" className={CLASSE_SELECT} {...register('tipo')}>
          {TIPOS.map((t) => (
            <option key={t} value={t}>
              {T.tipos[t]}
            </option>
          ))}
        </select>
      </div>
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
      <CampoTexto
        rotulo={T.inicio}
        type="month"
        erro={errors.inicioCompetencia?.message}
        {...register('inicioCompetencia')}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor="fixo-meio" className="text-sm font-medium">
          {textos.lancamento.meio}
        </label>
        <select id="fixo-meio" className={CLASSE_SELECT} {...register('meioPagamentoId')}>
          {meios.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="fixo-quem" className="text-sm font-medium">
          {textos.lancamento.quem}
        </label>
        <select id="fixo-quem" className={CLASSE_SELECT} {...register('responsavelId')}>
          {responsaveis.map((r) => (
            <option key={r.id} value={r.id}>
              {r.nome}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="fixo-categoria" className="text-sm font-medium">
          {textos.lancamento.categoria}
        </label>
        <select id="fixo-categoria" className={CLASSE_SELECT} {...register('categoriaId')}>
          <option value="">{textos.lancamento.semCategoria}</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {modoOrcamento && c.grupoOrcamento
                ? `${c.nome} · ${textos.cadastros.grupos[c.grupoOrcamento]}`
                : c.nome}
            </option>
          ))}
        </select>
      </div>
      <div className="flex gap-2">
        <button type="submit" className={BOTAO_PRIMARIO} disabled={ocupado}>
          {textos.cadastros.salvar}
        </button>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={aoConcluir}>
          {textos.cadastros.cancelar}
        </button>
      </div>
    </form>
  );
}
