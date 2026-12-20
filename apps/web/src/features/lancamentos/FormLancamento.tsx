import {
  type AbastecimentoEntrada,
  abastecimentoEntradaSchema,
  aplicarTeclaValor,
  bufferDeCentavos,
  type Combustivel,
  competenciaDaData,
  DESCRICAO_APORTE,
  exibirBuffer,
  formatarCompetenciaCurta,
  type LancamentoDto,
  lancamentoEntradaSchema,
  MAX_ETIQUETAS_POR_LANCAMENTO,
  type ParcelamentoForm,
  type ParteDaDivisao,
  type PreviaParcelamentoDto,
  parcelamentoEntradaSchema,
  parseValorBRL,
  redistribuirProporcional,
  type SugestaoEstabelecimentoDto,
  type TeclaValor,
  type TipoLancamento,
  valorDoBuffer,
} from '@extrato/shared';
import { type ClipboardEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT } from '../../components/classes';
import { Icone } from '../../components/Icone';
import { ErroApi } from '../../lib/api';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import type { ItemFila } from '../../lib/fila-offline/tipos';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import { useOnline } from '../../lib/useOnline';
import { useCategorias, useMeios, useResponsaveis, useVeiculos } from '../cadastros/api';
import { usePreferencias } from '../configuracoes/api';
import { useEtiquetas } from '../etiquetas/api';
import { useCriarParcelamento, usePreviaParcelamento } from '../parcelas/api';
import { PreviaParcelamento } from '../parcelas/PreviaParcelamento';
import { useReserva } from '../reserva/api';
import { faltaParaMeta } from '../reserva/falta-para-meta';
import { lerTresCasas } from '../veiculo/formatar';
import {
  type CorpoLancamento,
  useAtualizarLancamento,
  useCriarLancamento,
  usePadroes,
  useSugestoes,
} from './api';
import {
  ABASTECIMENTO_VAZIO,
  BlocoAbastecimento,
  type ErrosAbastecimento,
  type EstadoAbastecimento,
  estadoDoAbastecimento,
} from './BlocoAbastecimento';
import { BlocoDivisao, erroDaDivisao } from './BlocoDivisao';
import { ChipsSugestao } from './ChipsSugestao';
import { useFilaOffline } from './ProvedorFilaOffline';
import { TecladoValor } from './TecladoValor';
import { useChaveIdempotencia } from './useChaveIdempotencia';

const T = textos.lancamento;
const TP = textos.parcelas;
const TA = T.abastecimento;
const TIPOS: TipoLancamento[] = ['DESPESA', 'RECEITA', 'ESTORNO', 'APORTE_RESERVA'];

interface Campos {
  tipo: TipoLancamento;
  estabelecimento: string;
  meioPagamentoId: string;
  responsavelId: string;
  data: string;
  categoriaId: string;
  observacao: string;
  pagoComReserva: boolean;
  competencia: string;
  parcelar: boolean;
  numeroParcelas: string;
}

type CampoComErro = 'valor' | 'estabelecimento' | 'meioPagamentoId' | 'responsavelId' | 'data';

export interface FormLancamentoProps {
  /** RN-LAN-09: lançamento em fatura fechada; valor, data, meio e competência não editam. */
  travado?: boolean;
  inicial?: LancamentoDto | undefined;
  modo: 'novo' | 'edicao';
  onSalvo(l: LancamentoDto, opcoes: { novo: boolean }): void;
  /** Compra parcelada gravada (só no modo `novo`). */
  onParcelado?(): void;
  /** Lançamento novo guardado na fila do aparelho (RF-LAN-13); sem esta função, não se lança offline. */
  onGuardadoOffline?(opcoes: { novo: boolean }): void;
  /** RF-LAN-13: edita este item da fila (mantém a chave); ao salvar, só atualiza o item. */
  itemDaFila?: ItemFila;
  onItemAtualizado?(): void;
}

function camposIniciais(l: LancamentoDto | undefined): Campos {
  return {
    tipo: l?.tipo ?? 'DESPESA',
    estabelecimento: l?.estabelecimento ?? '',
    meioPagamentoId: l?.meioPagamento ? String(l.meioPagamento.id) : '',
    responsavelId: l ? String(l.responsavel.id) : '',
    data: l?.data ?? '',
    categoriaId: l?.categoria ? String(l.categoria.id) : '',
    observacao: l?.observacao ?? '',
    pagoComReserva: l?.pagoComReserva ?? false,
    competencia: l?.competenciaManual ? l.competencia : '',
    parcelar: false,
    numeroParcelas: '',
  };
}

const TECLA_FISICA: Record<string, TeclaValor> = {
  ',': ',',
  Backspace: '⌫',
};

/**
 * Tecla → tecla do valor. O ponto é separador de milhar (formatado sozinho) e é ignorado,
 * exceto o ponto do teclado numérico (`NumpadDecimal`), que vira vírgula.
 */
function teclaDe(key: string, code?: string): TeclaValor | null {
  if (/^[0-9]$/.test(key)) return key as TeclaValor;
  if (code === 'NumpadDecimal') return ',';
  return TECLA_FISICA[key] ?? null;
}

const idOuNulo = (v: string) => (v === '' ? null : Number(v));
const ddmm = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

/** S-05 (novo) e S-07 (edição): RF-LAN-01..08, HU-09, HU-10. */
export function FormLancamento({
  inicial,
  modo,
  onSalvo,
  onParcelado,
  onGuardadoOffline,
  itemDaFila,
  onItemAtualizado,
  travado = false,
}: FormLancamentoProps) {
  const formatarBRL = useFormatarBRL();
  const meiosAtivos = useMeios(false).data;
  const convencao = usePreferencias().data?.convencaoCompetencia;
  const responsaveisAtivos = useResponsaveis(false).data;
  const categoriasAtivas = useCategorias(false).data;
  const meios = meiosAtivos?.itens ?? [];
  const responsaveis = responsaveisAtivos?.itens ?? [];
  const categorias = categoriasAtivas?.itens ?? [];
  const veiculos = useVeiculos(false).data?.itens ?? [];
  const padroes = usePadroes();
  const criar = useCriarLancamento();
  const atualizar = useAtualizarLancamento();
  const previaParcelas = usePreviaParcelamento();
  const criarParcelamento = useCriarParcelamento();
  const chave = useChaveIdempotencia();
  const chaveParcelamento = useChaveIdempotencia();
  const fila = useFilaOffline();
  const online = useOnline();
  const listaDeEtiquetas = useEtiquetas(online);
  const etiquetasDisponiveis = listaDeEtiquetas.data?.itens ?? [];
  const etiquetasCarregadas = online && listaDeEtiquetas.data !== undefined;
  const { temCadastros } = fila;
  const [cadastrosLocais, setCadastrosLocais] = useState<boolean | null>(null);
  useEffect(() => {
    if (online || modo !== 'novo') return;
    let ativo = true;
    void temCadastros().then((ok) => {
      if (ativo) setCadastrosLocais(ok);
    });
    return () => {
      ativo = false;
    };
  }, [online, modo, temCadastros]);

  const [buffer, setBuffer] = useState(() => (inicial ? bufferDeCentavos(inicial.valor) : ''));
  // Campo de mês visível: competência já manual ou o usuário tocou em "editar".
  const [competenciaEditada, setCompetenciaEditada] = useState(inicial?.competenciaManual ?? false);
  // Em edição, a competência só vai no PUT se o usuário mexeu nela; omitida, o servidor mantém (RN-LAN-04/05).
  const [competenciaTocada, setCompetenciaTocada] = useState(false);
  const [maisOpcoes, setMaisOpcoes] = useState(
    Boolean(inicial?.observacao) ||
      (inicial?.pagoComReserva ?? false) ||
      (inicial?.etiquetas ?? []).length > 0,
  );
  const [digitouEstabelecimento, setDigitouEstabelecimento] = useState(false);
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [duplicidade, setDuplicidade] = useState<{
    detail: string;
    duplicados: LancamentoDto[];
    corpo: CorpoLancamento;
    novo: boolean;
  } | null>(null);
  const [conferido, setConferido] = useState<{ detail: string; corpo: CorpoLancamento } | null>(null);
  const [previa, setPrevia] = useState<{ dados: PreviaParcelamentoDto; corpo: ParcelamentoForm } | null>(
    null,
  );
  const [erros, setErros] = useState<Partial<Record<CampoComErro, string>>>({});
  const [abast, setAbast] = useState<EstadoAbastecimento>(() =>
    estadoDoAbastecimento(inicial?.abastecimento),
  );
  const [partes, setPartes] = useState<ParteDaDivisao[]>(() =>
    (inicial?.divisao ?? []).map((d) => ({ responsavelId: d.responsavelId, valor: d.valor })),
  );
  const [etiquetaIds, setEtiquetaIds] = useState<number[]>(() => (inicial?.etiquetas ?? []).map((e) => e.id));
  const [dividindo, setDividindo] = useState(partes.length > 0);
  const [errosAbast, setErrosAbast] = useState<ErrosAbastecimento>({});
  const refValor = useRef<HTMLInputElement>(null);

  const {
    register,
    control,
    watch,
    setValue,
    getValues,
    reset,
    setError,
    clearErrors,
    formState: { errors: errosDoServidor },
  } = useForm<Campos>({
    defaultValues: camposIniciais(inicial),
  });
  const campos = watch();
  const enviandoRef = useRef(false);

  // O aviso de duplicidade guarda o corpo enviado: qualquer alteração o invalida.
  useEffect(() => {
    const assinatura = watch(() => {
      setDuplicidade(null);
      setConferido(null);
    });
    return () => assinatura.unsubscribe();
  }, [watch]);

  useEffect(() => {
    refValor.current?.focus();
  }, []);

  // Duplicar (RF-LAN-10): cadastro inativo não vem pré-selecionado; o usuário escolhe outro.
  useEffect(() => {
    if (modo !== 'novo' || !inicial) return;
    const limpar = (
      campo: 'meioPagamentoId' | 'responsavelId' | 'categoriaId',
      ativos?: { id: number }[],
    ) => {
      if (ativos && getValues(campo) !== '' && !ativos.some((i) => String(i.id) === getValues(campo))) {
        setValue(campo, '');
      }
    };
    limpar('meioPagamentoId', meiosAtivos?.itens);
    limpar('responsavelId', responsaveisAtivos?.itens);
    limpar('categoriaId', categoriasAtivas?.itens);
  }, [modo, inicial, meiosAtivos, responsaveisAtivos, categoriasAtivas, getValues, setValue]);

  // Padrões (HU-09): meio, titular e hoje — só preenchem o que estiver vazio.
  useEffect(() => {
    const p = padroes.data;
    if (!p || modo !== 'novo') return;
    if (getValues('meioPagamentoId') === '' && p.meioPagamentoId !== null) {
      setValue('meioPagamentoId', String(p.meioPagamentoId));
    }
    if (getValues('responsavelId') === '' && p.responsavelId !== null) {
      setValue('responsavelId', String(p.responsavelId));
    }
    if (getValues('data') === '') setValue('data', p.hoje);
  }, [padroes.data, modo, getValues, setValue]);

  const prefixo =
    digitouEstabelecimento && campos.estabelecimento !== escolhida ? campos.estabelecimento : '';
  const sugestoes = useSugestoes(prefixo);
  const listaSugestoes = prefixo.trim().length >= 2 ? (sugestoes.data?.itens ?? []) : [];

  // RN-LAN-12 (Q-3): trocar o tipo limpa o que deixa de se aplicar, com aviso. O servidor recusa o resto.
  const ehAporteNovo = modo === 'novo' && campos.tipo === 'APORTE_RESERVA';
  const [avisoDeLimpeza, setAvisoDeLimpeza] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: só quando o tipo muda
  useEffect(() => {
    const tipo = getValues('tipo');
    const limpou: string[] = [];
    if ((tipo === 'RECEITA' || tipo === 'APORTE_RESERVA') && getValues('categoriaId') !== '') {
      setValue('categoriaId', '');
      limpou.push(T.categoria.toLowerCase());
    }
    if (tipo === 'APORTE_RESERVA' && getValues('meioPagamentoId') !== '') {
      setValue('meioPagamentoId', '');
      limpou.push(T.meio.toLowerCase());
    }
    if (tipo === 'RECEITA') {
      const m = meios.find((x) => String(x.id) === getValues('meioPagamentoId'));
      if (m?.tipo === 'CREDITO') {
        setValue('meioPagamentoId', '');
        limpou.push(T.meio.toLowerCase());
      }
    }
    setAvisoDeLimpeza(limpou.length > 0 ? T.camposLimpos(limpou.join(' e ')) : null);
  }, [campos.tipo]);

  const reserva = useReserva({ habilitada: ehAporteNovo });
  const falta = ehAporteNovo ? faltaParaMeta(reserva.data) : null;

  const valor = valorDoBuffer(buffer);
  // RN-RES-07: o aporte à reserva é só o valor; descrição, meio, categoria e responsável são automáticos.
  const ehAporte = campos.tipo === 'APORTE_RESERVA';
  const ehReceita = campos.tipo === 'RECEITA';
  const temCategoria = !ehAporte && !ehReceita;
  const podeSalvar = valor !== null && valor > 0 && (ehAporte || campos.estabelecimento.trim() !== '');
  // RN-LAN-12: receita não entra em cartão de crédito.
  const meiosDoTipo = ehReceita ? meios.filter((m) => m.tipo !== 'CREDITO') : meios;
  const enviando = criar.isPending || atualizar.isPending || previaParcelas.isPending;
  // Parcelar só vale para despesa nova (HU-15).
  const parcelando = modo === 'novo' && campos.tipo === 'DESPESA' && campos.parcelar;
  // T2-O3 #10: só despesa e estorno se dividem; a fila offline e o parcelamento não carregam divisão.
  const podeDividir =
    (campos.tipo === 'DESPESA' || campos.tipo === 'ESTORNO') &&
    !parcelando &&
    online &&
    responsaveis.length >= 2 &&
    inicial?.parcela == null;
  const divisaoAtiva = podeDividir && dividindo;
  const principalId = campos.responsavelId === '' ? null : Number(campos.responsavelId);

  // O valor mudou: a divisão acompanha na mesma proporção (RN-DIV-04).
  // biome-ignore lint/correctness/useExhaustiveDependencies: reage só ao valor do lançamento
  useEffect(() => {
    setPartes((atual) => {
      const total = atual.reduce((s, p) => s + p.valor, 0);
      return atual.length === 0 || valor === null || valor === total
        ? atual
        : redistribuirProporcional(atual, valor);
    });
  }, [valor]);

  function alternarDivisao() {
    if (dividindo) {
      setDividindo(false);
      setPartes([]);
    } else {
      setDividindo(true);
      if (principalId !== null) setPartes([{ responsavelId: principalId, valor: valor ?? 0 }]);
    }
  }

  // Abastecimento (F2): despesa à vista numa categoria de combustível, com algum veículo cadastrado.
  const ehCombustivel = categorias.some((c) => String(c.id) === campos.categoriaId && c.combustivel);
  const mostrarAbastecimento =
    campos.tipo === 'DESPESA' &&
    ehCombustivel &&
    !parcelando &&
    (veiculos.length > 0 || Boolean(inicial?.abastecimento));
  const vaiRemoverAbastecimento =
    modo === 'edicao' && Boolean(inicial?.abastecimento) && (!mostrarAbastecimento || abast.veiculoId === '');

  const meioSelecionado = meios.find((m) => String(m.id) === campos.meioPagamentoId);
  const competenciaCalculada =
    meioSelecionado && campos.data && convencao
      ? competenciaDaData(campos.data, meioSelecionado, convencao)
      : null;

  function limparErro(c: CampoComErro) {
    if (c === 'estabelecimento') clearErrors('estabelecimento');
    setErros((e) => (e[c] ? { ...e, [c]: undefined } : e));
  }

  function tecla(t: TeclaValor) {
    setBuffer((b) => aplicarTeclaValor(b, t));
    setDuplicidade(null);
    setConferido(null);
    limparErro('valor');
  }

  function aoTeclarValor(e: KeyboardEvent<HTMLInputElement>) {
    const t = teclaDe(e.key, e.code);
    if (t) {
      e.preventDefault();
      tecla(t);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
    }
  }

  /** Colar: o texto inteiro é interpretado como BRL; inválido é recusado sem mexer no valor. */
  function aoColarValor(e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const c = parseValorBRL(e.clipboardData.getData('text'));
    if (c === null) {
      setErros((atual) => ({ ...atual, valor: T.valorColadoInvalido }));
      return;
    }
    setBuffer(bufferDeCentavos(c));
    setDuplicidade(null);
    setConferido(null);
    limparErro('valor');
  }

  /** Teclado virtual do sistema (sem keydown confiável): interpreta a diferença do texto. */
  function aoMudarValor(novoTexto: string) {
    const atual = exibirBuffer(buffer);
    if (novoTexto.length < atual.length) return tecla('⌫');
    const t = teclaDe(novoTexto.slice(-1));
    if (t) tecla(t);
  }

  function escolherSugestao(s: SugestaoEstabelecimentoDto) {
    setValue('estabelecimento', s.estabelecimento);
    setEscolhida(s.estabelecimento);
    setValue('tipo', s.tipo);
    // Só preenche itens ativos (as listas aqui já são só de ativos).
    if (s.meioPagamentoId !== null && meios.some((m) => m.id === s.meioPagamentoId)) {
      setValue('meioPagamentoId', String(s.meioPagamentoId));
    }
    if (s.responsavelId !== null && responsaveis.some((r) => r.id === s.responsavelId)) {
      setValue('responsavelId', String(s.responsavelId));
    }
    if (s.categoriaId !== null && categorias.some((c) => c.id === s.categoriaId)) {
      setValue('categoriaId', String(s.categoriaId));
    }
    limparErro('estabelecimento');
  }

  function montarCorpo(c: Campos): CorpoLancamento {
    const competencia = competenciaEditada && c.competencia !== '' ? c.competencia : null;
    const corpo: CorpoLancamento = {
      tipo: c.tipo,
      valor: valor ?? 0,
      estabelecimento: c.tipo === 'APORTE_RESERVA' ? DESCRICAO_APORTE : c.estabelecimento.trim(),
      data: c.data,
      meioPagamentoId: c.tipo === 'APORTE_RESERVA' ? null : Number(c.meioPagamentoId),
      responsavelId: Number(c.responsavelId),
      categoriaId: c.tipo === 'DESPESA' || c.tipo === 'ESTORNO' ? idOuNulo(c.categoriaId) : null,
      observacao: c.observacao.trim() === '' ? null : c.observacao.trim(),
      pagoComReserva: c.tipo === 'DESPESA' && c.pagoComReserva,
      confirmarDuplicidade: false,
    };
    if (modo === 'novo' || competenciaTocada) corpo.competencia = competencia;
    // #8: com a lista carregada, a seleção é a verdade (na edição, vazia limpa); sem ela, omite e mantém.
    if (etiquetasCarregadas && (etiquetaIds.length > 0 || modo === 'edicao')) corpo.etiquetaIds = etiquetaIds;
    if (divisaoAtiva && partes.length >= 2) corpo.divisao = partes;
    else if (modo === 'edicao' && (inicial?.divisao ?? []).length > 0) corpo.divisao = [];
    const a = montarAbastecimento();
    if (a) corpo.abastecimento = a;
    else if (vaiRemoverAbastecimento) corpo.abastecimento = null;
    return corpo;
  }

  /** Texto do bloco → entrada do contrato (milésimos, ml, km); campos inválidos viram `undefined` e o schema acusa. */
  function montarAbastecimento(): AbastecimentoEntrada | null {
    if (!mostrarAbastecimento || abast.veiculoId === '') return null;
    const litros = abast.litros.trim() === '' ? undefined : (lerTresCasas(abast.litros) ?? Number.NaN);
    return {
      veiculoId: Number(abast.veiculoId),
      odometroKm: abast.km === '' ? Number.NaN : Number(abast.km),
      precoLitro: lerTresCasas(abast.preco) ?? Number.NaN,
      tanqueCheio: abast.cheio,
      ...(litros !== undefined && { litros }),
      ...(abast.combustivel !== '' && { combustivel: abast.combustivel as Combustivel }),
    };
  }

  function validarAbastecimento(corpo: CorpoLancamento): boolean {
    const a = corpo.abastecimento;
    if (!a) {
      setErrosAbast({});
      return true;
    }
    const r = abastecimentoEntradaSchema.safeParse(a);
    const novos: ErrosAbastecimento = {};
    if (!r.success) {
      for (const i of r.error.issues) {
        if (i.path[0] === 'odometroKm') novos.km = TA.kmObrigatorio;
        else if (i.path[0] === 'precoLitro') novos.preco = TA.precoObrigatorio;
        else if (i.path[0] === 'litros') novos.litros = TA.litrosInvalido;
      }
    }
    setErrosAbast(novos);
    return Object.keys(novos).length === 0;
  }

  function validar(corpo: CorpoLancamento): boolean {
    const novos: Partial<Record<CampoComErro, string>> = {};
    if (!(corpo.valor > 0)) novos.valor = T.valorObrigatorio;
    if (corpo.estabelecimento === '') novos.estabelecimento = T.estabelecimentoObrigatorio;
    const r = lancamentoEntradaSchema.safeParse(corpo);
    for (const issue of r.success ? [] : r.error.issues) {
      const campo = issue.path[0];
      if ((campo === 'meioPagamentoId' || campo === 'responsavelId' || campo === 'data') && !novos[campo]) {
        novos[campo] = campo === 'data' ? issue.message : T.escolhaUmaOpcao;
      }
    }
    setErros(novos);
    const abastecimentoOk = validarAbastecimento(corpo);
    if (novos.valor) refValor.current?.focus();
    return Object.keys(novos).length === 0 && abastecimentoOk;
  }

  function limparParaNovo() {
    const { meioPagamentoId, responsavelId } = getValues();
    reset({
      ...camposIniciais(undefined),
      meioPagamentoId,
      responsavelId,
      data: padroes.data?.hoje ?? getValues('data'),
    });
    setBuffer('');
    setCompetenciaEditada(false);
    setCompetenciaTocada(false);
    setMaisOpcoes(false);
    setDigitouEstabelecimento(false);
    setEscolhida(null);
    setErros({});
    setAbast(ABASTECIMENTO_VAZIO);
    setErrosAbast({});
    refValor.current?.focus();
  }

  /** Guarda o lançamento na fila do aparelho com a chave da tentativa; devolve se foi guardado. */
  async function guardarOffline(corpo: CorpoLancamento, chaveItem: string, novo: boolean): Promise<boolean> {
    const T_OFF = textos.lancamento.offline;
    if (!onGuardadoOffline || !fila.disponivel) {
      setMensagem(T_OFF.indisponivel);
      return false;
    }
    if (!(await fila.temCadastros())) {
      setMensagem(T_OFF.semCadastros);
      return false;
    }
    const r = await fila.enfileirar(corpo, chaveItem);
    if (!r.ok) {
      setMensagem(r.motivo === 'CHEIA' ? T_OFF.cheia : T_OFF.indisponivel);
      return false;
    }
    chave.renovar();
    if (novo) limparParaNovo();
    onGuardadoOffline({ novo });
    return true;
  }

  async function enviar(corpo: CorpoLancamento, novo: boolean) {
    // Evita POST duplo (toques repetidos antes de `isPending` refletir na tela).
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setMensagem(null);
    setDuplicidade(null);
    setConferido(null);
    try {
      let salvo: LancamentoDto;
      if (modo === 'edicao' && inicial) {
        salvo = await atualizar.mutateAsync({ id: inicial.id, corpo });
      } else if (itemDaFila) {
        // Item da fila editado: continua na fila com a mesma chave e é reenviado (RF-LAN-13).
        await fila.reenviar(itemDaFila.id, { corpo });
        onItemAtualizado?.();
        return;
      } else {
        // A confirmação de duplicidade não muda a chave (o servidor também a ignora no hash).
        const { confirmarDuplicidade: _, ...semConfirmacao } = corpo;
        const chaveItem = chave.chavePara(semConfirmacao);
        if (!online) {
          await guardarOffline(corpo, chaveItem, novo);
          return;
        }
        try {
          salvo = await criar.mutateAsync({ corpo, chave: chaveItem });
        } catch (e) {
          // O POST pode ter chegado ao servidor sem a resposta voltar: a fila reenvia com a MESMA chave.
          if (e instanceof ErroApi && e.status === 0 && fila.disponivel && onGuardadoOffline) {
            if (await guardarOffline(corpo, chaveItem, novo)) return;
          }
          throw e;
        }
        chave.renovar();
      }
      if (novo) limparParaNovo();
      onSalvo(salvo, { novo });
    } catch (e) {
      if (e instanceof ErroApi && e.code === 'POSSIVEL_DUPLICIDADE') {
        setDuplicidade({ detail: e.detail, duplicados: e.dados?.duplicados ?? [], corpo, novo });
        return;
      }
      if (e instanceof ErroApi && e.code === 'CONFIRMACAO_CONFERIDO_NECESSARIA') {
        setConferido({ detail: e.detail, corpo });
        return;
      }
      if (e instanceof ErroApi && e.code === 'ODOMETRO_INCOERENTE') {
        setErrosAbast({ km: e.detail });
        return;
      }
      if (!aplicarErrosDosCampos(e, setError, ['estabelecimento'])) setMensagem(mensagemDoErro(e));
    } finally {
      enviandoRef.current = false;
    }
  }

  function tentarSalvar(novo: boolean) {
    if (enviandoRef.current) return;
    const campos = getValues();
    const corpo = montarCorpo(campos);
    const erroDivisao = divisaoAtiva ? erroDaDivisao(partes, valor ?? 0, principalId) : null;
    if (erroDivisao) {
      setMensagem(erroDivisao);
      return;
    }
    const valido = validar(corpo);
    if (parcelando) {
      void pedirPrevia(campos, valido);
      return;
    }
    if (!valido) return;
    void enviar(corpo, novo);
  }

  async function pedirPrevia(c: Campos, valido: boolean) {
    const total = c.numeroParcelas.trim() === '' ? Number.NaN : Number(c.numeroParcelas);
    const form: ParcelamentoForm = {
      estabelecimento: c.estabelecimento.trim(),
      valorParcela: valor ?? 0,
      totalParcelas: total,
      dataCompra: c.data,
      meioPagamentoId: Number(c.meioPagamentoId),
      responsavelId: Number(c.responsavelId),
      categoriaId: idOuNulo(c.categoriaId),
      primeiraCompetencia: competenciaEditada && c.competencia !== '' ? c.competencia : null,
    };
    const r = parcelamentoEntradaSchema.safeParse(form);
    const erroParcelas = r.success ? undefined : r.error.issues.find((i) => i.path[0] === 'totalParcelas');
    if (erroParcelas) setError('numeroParcelas', { type: 'validate', message: erroParcelas.message });
    if (!valido || erroParcelas) return;
    enviandoRef.current = true;
    setMensagem(null);
    try {
      setPrevia({ dados: await previaParcelas.mutateAsync(form), corpo: form });
    } catch (e) {
      if (!aplicarErrosDoParcelamento(e)) setMensagem(mensagemDoErro(e));
    } finally {
      enviandoRef.current = false;
    }
  }

  /** 422 da prévia/confirmação: liga `totalParcelas`, `valorParcela` e `estabelecimento` aos campos. */
  function aplicarErrosDoParcelamento(e: unknown): boolean {
    if (!(e instanceof ErroApi)) return false;
    let aplicou = false;
    for (const item of e.erros) {
      if (item.campo === 'totalParcelas')
        setError('numeroParcelas', { type: 'server', message: item.mensagem });
      else if (item.campo === 'valorParcela') setErros((atual) => ({ ...atual, valor: item.mensagem }));
      else if (item.campo === 'estabelecimento')
        setError('estabelecimento', { type: 'server', message: item.mensagem });
      else continue;
      aplicou = true;
    }
    if (aplicou) setPrevia(null);
    return aplicou;
  }

  async function confirmarParcelamento() {
    if (!previa || enviandoRef.current) return;
    enviandoRef.current = true;
    setMensagem(null);
    try {
      await criarParcelamento.mutateAsync({
        corpo: previa.corpo,
        chave: chaveParcelamento.chavePara(previa.corpo),
      });
      chaveParcelamento.renovar();
      onParcelado?.();
    } catch (e) {
      if (!aplicarErrosDoParcelamento(e)) setMensagem(mensagemDoErro(e));
    } finally {
      enviandoRef.current = false;
    }
  }

  const erroEstabelecimento = erros.estabelecimento ?? errosDoServidor.estabelecimento?.message;

  if (previa) {
    return (
      <div className="flex flex-col gap-3">
        {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
        <PreviaParcelamento
          previa={previa.dados}
          enviando={criarParcelamento.isPending}
          onConfirmar={() => void confirmarParcelamento()}
          onVoltar={() => {
            setMensagem(null);
            setPrevia(null);
          }}
        />
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        tentarSalvar(false);
      }}
      className="flex flex-col gap-3"
    >
      {/* RN-LAN-08/09: o tipo é campo vinculado à fatura; travado em fatura fechada. */}
      <fieldset className="flex gap-1">
        <legend className="sr-only">{T.tipo}</legend>
        {TIPOS.map((t) => (
          <label key={t} className="flex-1">
            <input type="radio" value={t} className="peer sr-only" disabled={travado} {...register('tipo')} />
            <span className="flex min-h-11 items-center justify-center rounded-lg border border-campo px-2 text-sm peer-disabled:opacity-60 peer-checked:border-marca peer-checked:bg-marca peer-checked:font-semibold peer-checked:text-sobre-marca peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2">
              {T.tipos[t]}
            </span>
          </label>
        ))}
      </fieldset>

      <CampoTexto
        ref={refValor}
        rotulo={parcelando ? TP.valorParcela : T.valor}
        // Sem teclado nativo: o valor entra pelo TecladoValor; teclas físicas seguem via aplicarTeclaValor.
        inputMode="none"
        disabled={travado}
        autoComplete="off"
        value={exibirBuffer(buffer)}
        onKeyDown={aoTeclarValor}
        onPaste={aoColarValor}
        onChange={(e) => aoMudarValor(e.target.value)}
        erro={erros.valor}
        className="text-center font-mono text-[clamp(2rem,11vw,2.75rem)] font-bold tabular-nums"
      />

      {falta !== null && (
        <button
          type="button"
          className={BOTAO_SECUNDARIO}
          onClick={() => {
            setBuffer(bufferDeCentavos(falta));
            limparErro('valor');
          }}
        >
          {T.completarMeta(formatarBRL(falta))}
        </button>
      )}

      {parcelando && (
        <CampoTexto
          rotulo={TP.numeroParcelas}
          type="number"
          inputMode="numeric"
          erro={errosDoServidor.numeroParcelas?.message}
          {...register('numeroParcelas', { onChange: () => clearErrors('numeroParcelas') })}
        />
      )}

      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      {modo === 'novo' && !online && !parcelando && !itemDaFila && (
        <Aviso tom="info">
          {!fila.disponivel
            ? textos.lancamento.offline.indisponivel
            : cadastrosLocais === false
              ? textos.lancamento.offline.semCadastros
              : textos.lancamento.offline.aviso}
        </Aviso>
      )}
      {conferido && (
        <Aviso tom="info">
          <p>{conferido.detail}</p>
          <div className="mt-2">
            <button
              type="button"
              className={BOTAO_PRIMARIO}
              aria-busy={enviando || undefined}
              onClick={() => void enviar({ ...conferido.corpo, confirmarConferido: true }, false)}
            >
              {textos.lista.confirmarConferido}
            </button>
          </div>
        </Aviso>
      )}
      {duplicidade && (
        <Aviso tom="info">
          <p>{duplicidade.detail}</p>
          <ul className="my-2">
            {duplicidade.duplicados.map((d) => (
              <li key={d.id}>{`${d.estabelecimento} · ${ddmm(d.data)} · ${formatarBRL(d.valor)}`}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={BOTAO_PRIMARIO}
              aria-busy={enviando || undefined}
              onClick={() =>
                void enviar({ ...duplicidade.corpo, confirmarDuplicidade: true }, duplicidade.novo)
              }
            >
              {T.salvarMesmoAssim}
            </button>
            <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setDuplicidade(null)}>
              {T.voltar}
            </button>
          </div>
        </Aviso>
      )}

      {!ehAporte && (
        <>
          <CampoTexto
            rotulo={ehReceita ? T.descricaoDaReceita : T.estabelecimento}
            autoComplete="off"
            erro={erroEstabelecimento}
            {...register('estabelecimento', {
              onChange: () => {
                setDigitouEstabelecimento(true);
                limparErro('estabelecimento');
              },
            })}
          />
          <ChipsSugestao sugestoes={listaSugestoes} onEscolher={escolherSugestao} />
        </>
      )}
      {avisoDeLimpeza && <Aviso tom="info">{avisoDeLimpeza}</Aviso>}

      {!ehAporte && (
        <Controller
          control={control}
          name="meioPagamentoId"
          render={({ field: { ref: _ref, ...field } }) => (
            <CampoSelect
              rotulo={T.meio}
              disabled={travado}
              erro={erros.meioPagamentoId}
              {...field}
              onChange={(v) => {
                field.onChange(v);
                limparErro('meioPagamentoId');
              }}
            >
              {field.value === '' && <option value="" disabled />}
              {meiosDoTipo.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
              {modo === 'edicao' &&
                inicial?.meioPagamento &&
                !meiosDoTipo.some((m) => m.id === inicial.meioPagamento?.id) && (
                  <option value={inicial.meioPagamento.id}>{inicial.meioPagamento.nome}</option>
                )}
            </CampoSelect>
          )}
        />
      )}
      {!ehAporte && (
        <Controller
          control={control}
          name="responsavelId"
          render={({ field: { ref: _ref, ...field } }) => (
            <CampoSelect
              rotulo={T.quem}
              erro={erros.responsavelId}
              {...field}
              onChange={(v) => {
                field.onChange(v);
                limparErro('responsavelId');
              }}
            >
              {field.value === '' && <option value="" disabled />}
              {responsaveis.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nome}
                </option>
              ))}
              {modo === 'edicao' && inicial && !responsaveis.some((r) => r.id === inicial.responsavel.id) && (
                <option value={inicial.responsavel.id}>{inicial.responsavel.nome}</option>
              )}
            </CampoSelect>
          )}
        />
      )}
      {podeDividir && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            aria-expanded={dividindo}
            onClick={alternarDivisao}
            className="min-h-11 self-start text-sm font-medium underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {dividindo ? textos.lancamento.divisao.desfazer : textos.lancamento.divisao.abrir}
          </button>
          {divisaoAtiva && (
            <BlocoDivisao
              total={valor ?? 0}
              principalId={principalId}
              responsaveis={responsaveis}
              partes={partes}
              onChange={setPartes}
            />
          )}
        </div>
      )}
      <div className="flex flex-col gap-1">
        <CampoTexto
          rotulo={T.data}
          type="date"
          disabled={travado}
          erro={erros.data}
          {...register('data', { onChange: () => limparErro('data') })}
        />
        {padroes.data && campos.data === padroes.data.hoje && (
          <p className="text-sm text-texto-2">{T.hoje(ddmm(campos.data))}</p>
        )}
      </div>
      {temCategoria && (
        <Controller
          control={control}
          name="categoriaId"
          render={({ field: { ref: _ref, ...field } }) => (
            <CampoSelect rotulo={T.categoria} {...field}>
              <option value="">{T.semCategoria}</option>
              {/* 50/30/20 desligado ou não: a opção mostra só o nome (D-03, RN-ORC-01). */}
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
              {modo === 'edicao' &&
                inicial?.categoria &&
                !categorias.some((c) => c.id === inicial.categoria?.id) && (
                  <option value={inicial.categoria.id}>{inicial.categoria.nome}</option>
                )}
            </CampoSelect>
          )}
        />
      )}

      {mostrarAbastecimento && (
        <BlocoAbastecimento veiculos={veiculos} valor={abast} onChange={setAbast} erros={errosAbast} />
      )}
      {campos.tipo === 'DESPESA' && ehCombustivel && campos.parcelar && (
        <p className="text-sm text-texto-2">{TA.parceladoSemBloco}</p>
      )}
      {vaiRemoverAbastecimento && <Aviso tom="info">{TA.removera}</Aviso>}

      {competenciaEditada ? (
        <div className="flex flex-col gap-1">
          <CampoTexto
            rotulo={T.mesCompetencia}
            type="month"
            disabled={travado}
            {...register('competencia', { onChange: () => setCompetenciaTocada(true) })}
          />
          <p className="text-sm text-texto-2">{T.competenciaManual}</p>
        </div>
      ) : (
        competenciaCalculada && (
          <p className="flex items-center gap-2 text-sm">
            <span>
              {meioSelecionado?.tipo === 'CREDITO'
                ? T.faturaDe(formatarCompetenciaCurta(competenciaCalculada))
                : T.competencia(formatarCompetenciaCurta(competenciaCalculada))}
            </span>
            {!travado && (
              <button
                type="button"
                className="min-h-11 px-2 text-link underline focus-visible:outline-2 focus-visible:outline-offset-2"
                onClick={() => {
                  setValue('competencia', competenciaCalculada);
                  setCompetenciaEditada(true);
                  setCompetenciaTocada(true);
                }}
              >
                {T.editarCompetencia}
              </button>
            )}
          </p>
        )
      )}

      <div className="flex flex-col gap-2">
        <button
          type="button"
          aria-expanded={maisOpcoes}
          onClick={() => setMaisOpcoes((v) => !v)}
          className="flex min-h-11 items-center gap-2 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <Icone nome="chevron" className={`size-4 transition-transform ${maisOpcoes ? 'rotate-90' : ''}`} />
          {T.maisOpcoes}
        </button>
        {maisOpcoes && (
          <div className="flex flex-col gap-3">
            <CampoTexto rotulo={T.observacao} {...register('observacao')} />
            {etiquetasCarregadas && (
              <fieldset className="flex flex-col gap-1">
                <legend className="text-sm font-medium">{textos.etiquetas.campo}</legend>
                {etiquetasDisponiveis.length === 0 ? (
                  <p className="text-sm text-texto-2">{textos.etiquetas.semEtiquetas}</p>
                ) : (
                  <ul className="flex flex-wrap gap-2">
                    {etiquetasDisponiveis.map((x) => {
                      const marcada = etiquetaIds.includes(x.id);
                      const cheio = !marcada && etiquetaIds.length >= MAX_ETIQUETAS_POR_LANCAMENTO;
                      return (
                        <li key={x.id}>
                          <label className="flex min-h-11 items-center gap-2 rounded-lg border border-campo px-3">
                            <input
                              type="checkbox"
                              className="size-5"
                              checked={marcada}
                              disabled={cheio}
                              onChange={() =>
                                setEtiquetaIds((atual) =>
                                  marcada ? atual.filter((i) => i !== x.id) : [...atual, x.id],
                                )
                              }
                            />
                            {x.nome}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {etiquetaIds.length >= MAX_ETIQUETAS_POR_LANCAMENTO && (
                  <p className="text-sm text-texto-2">{textos.etiquetas.limite}</p>
                )}
              </fieldset>
            )}
            {campos.tipo === 'DESPESA' && (
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" className="size-5" {...register('pagoComReserva')} />
                {T.pagoComReserva}
              </label>
            )}
            {modo === 'novo' && !itemDaFila && campos.tipo === 'DESPESA' && (
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" className="size-5" {...register('parcelar')} />
                {TP.parcelar}
              </label>
            )}
          </div>
        )}
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          className={`${BOTAO_PRIMARIO} flex-1 ${podeSalvar ? '' : 'opacity-60'}`}
          aria-disabled={podeSalvar ? undefined : true}
          aria-busy={enviando || undefined}
          onClick={() => tentarSalvar(false)}
        >
          {T.salvar}
        </button>
        {modo === 'novo' && !parcelando && !itemDaFila && (
          <button
            type="button"
            className={`${BOTAO_SECUNDARIO} flex-1 ${podeSalvar ? '' : 'opacity-60'}`}
            aria-disabled={podeSalvar ? undefined : true}
            onClick={() => tentarSalvar(true)}
          >
            {T.salvarENovo}
          </button>
        )}
      </div>

      {!travado && <TecladoValor onTecla={tecla} />}
    </form>
  );
}

interface CampoSelectProps {
  rotulo: string;
  erro?: string | undefined;
  value: string;
  name: string;
  onChange(v: string): void;
  onBlur(): void;
  disabled?: boolean | undefined;
  children: React.ReactNode;
}

function CampoSelect({ rotulo, erro, value, name, onChange, onBlur, disabled, children }: CampoSelectProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {rotulo}
      </label>
      <select
        id={id}
        name={name}
        value={value}
        disabled={disabled}
        onBlur={onBlur}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? `${id}-erro` : undefined}
        className={`${CLASSE_SELECT} ${erro ? 'border-perigo' : ''}`}
      >
        {children}
      </select>
      {erro && (
        <p id={`${id}-erro`} className="text-sm text-perigo">
          {erro}
        </p>
      )}
    </div>
  );
}
