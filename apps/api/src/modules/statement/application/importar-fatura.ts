import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import type { ContextoExecucao } from '../../../application/contexto';
import {
  type Competencia,
  dataNoFuso,
  type ErroDeNegocio,
  falha,
  naoEncontrado,
  ok,
  type Result,
} from '../../../shared-kernel';
import {
  diferencaDaExtracao,
  type FaturaExtraida,
  type FaturaItem,
  faturaExistente,
  faturaJaFechada,
  faturaJaImportada,
  faturaNaoReconhecida,
  meioNaoECredito,
  normalizarDescricaoParaGravar,
  type RepositorioFaturas,
} from '../domain';
import type { DepsStatement } from './deps';
import {
  type ConferenciaVisao,
  candidatosDaFatura,
  casarItens,
  contextoCasamento,
  montarConferencia,
} from './montar-conferencia';

export interface EntradaImportarFatura {
  bytes: Uint8Array;
  meioPagamentoId: number;
  competencia: Competencia;
  substituir: boolean;
  /** Só para abrir o PDF; nunca gravada nem logada (UC-10 A1). */
  senha?: string;
}

type EntradaComExtracao = EntradaImportarFatura & { hash: string; extraida: FaturaExtraida };

/** `2026-12-20` → `20/12/2026`. */
const dataBr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/**
 * HU-18, UC-10: lê o PDF em memória, extrai os itens pelo parser do emissor, grava `fatura` e
 * `fatura_item` e casa com os lançamentos (RN-FAT-01..14, 18). O PDF nunca sai da memória da
 * requisição. Ordem (decisão do controlador): valida meio e hash numa leitura curta, extrai FORA da
 * transação de escrita (sem segurar conexão durante o pdf.js) e só então abre a UoW de escrita.
 */
export class ImportarFatura<Cx> extends CasoDeUsoFinanceiro<EntradaComExtracao, ConferenciaVisao, Cx> {
  constructor(
    private readonly uowDeLeitura: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsStatement<Cx>,
  ) {
    super(uowDeLeitura);
  }

  override async rodar(e: EntradaImportarFatura, ctx: ContextoExecucao): Promise<Result<ConferenciaVisao>> {
    const autorizado = this.autorizar(e as EntradaComExtracao, ctx);
    if (!autorizado.ok) return autorizado;
    const usuarioId = ctx.usuarioId as number;
    const hash = this.deps.sha256(e.bytes);

    const pre = await this.uowDeLeitura.executar(async (cx) => {
      // Recusa antes de gastar CPU no PDF; a guarda definitiva roda na gravação (RN-PLA-04).
      const escrita = await this.deps.guarda.garantirEscrita(cx, usuarioId);
      if (!escrita.ok) return escrita;
      const incluida = await this.deps.guarda.garantirFuncionalidade(cx, usuarioId, 'importacaoPdf');
      if (!incluida.ok) return incluida;
      const meio = await this.validarMeio(cx, usuarioId, e.meioPagamentoId);
      if (!meio.ok) return meio;
      const repetida = await this.jaImportada(cx, usuarioId, hash);
      return repetida ? falha(repetida) : ok(meio.valor);
    });
    if (!pre.ok) return pre;

    const extraida = await this.extrair(e, pre.valor.emissor);
    if (!extraida.ok) return extraida;
    return super.rodar({ ...e, hash, extraida: extraida.valor }, ctx);
  }

  private async validarMeio(
    cx: Cx,
    usuarioId: number,
    meioId: number,
  ): Promise<Result<{ emissor: string | null }>> {
    const meio = await this.deps.cadastros(cx, usuarioId).meio(meioId);
    if (!meio) return falha(naoEncontrado());
    if (meio.tipo !== 'CREDITO') return falha(meioNaoECredito());
    return ok({ emissor: meio.emissor });
  }

  /** RN-FAT-02: `FATURA_JA_IMPORTADA` com a data da importação no fuso do usuário. */
  private async jaImportada(cx: Cx, usuarioId: number, hash: string): Promise<ErroDeNegocio | null> {
    const achada = await this.deps.faturas(cx, usuarioId).buscarPorHash(hash);
    if (!achada) return null;
    const fuso = await this.deps.cadastros(cx, usuarioId).fuso();
    return faturaJaImportada(achada.id, dataBr(dataNoFuso(achada.importadaEm, fuso)));
  }

  /** Fora de transação: texto do PDF → parser do emissor (genérico como fallback, Q-01). */
  private async extrair(e: EntradaImportarFatura, emissor: string | null): Promise<Result<FaturaExtraida>> {
    const texto = await this.deps.extrator.extrair(e.bytes, e.senha);
    if (!texto.ok) return texto;
    const parser = this.deps.parsers.escolher(emissor, texto.valor);
    if (!parser) return falha(faturaNaoReconhecida());
    let extraida: FaturaExtraida;
    try {
      extraida = parser.extrair(texto.valor, { competencia: e.competencia });
    } catch {
      return falha(faturaNaoReconhecida());
    }
    // UC-10 E2: nenhum item extraído.
    if (extraida.itens.length === 0) return falha(faturaNaoReconhecida());
    return ok(extraida);
  }

  protected async executarPara(
    e: EntradaComExtracao,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<ConferenciaVisao>> {
    const meio = await this.validarMeio(cx, usuarioId, e.meioPagamentoId);
    if (!meio.ok) return meio;
    const repetida = await this.jaImportada(cx, usuarioId, e.hash);
    if (repetida) return falha(repetida);

    const faturas = this.deps.faturas(cx, usuarioId);
    const lancamentos = this.deps.lancamentos(cx, usuarioId);
    const { extraida } = e;
    const cabecalho = {
      totalFatura: extraida.totalFatura,
      dataFechamento: extraida.dataFechamento,
      dataVencimento: extraida.dataVencimento,
      hashArquivo: e.hash,
      diferencaExtracao: diferencaDaExtracao(extraida),
    };

    const faturaId = await this.prepararFatura(e, usuarioId, cx, faturas, cabecalho);
    if (!faturaId.ok) return faturaId;
    const id = faturaId.valor;

    await faturas.inserirItens(
      id,
      extraida.itens.map(
        (i, n): Omit<FaturaItem, 'id'> => ({
          ordem: n + 1,
          data: i.data,
          descricaoOriginal: i.descricao,
          descricaoNormalizada: normalizarDescricaoParaGravar(i.descricao),
          valor: i.valor,
          parcelaNumero: i.parcelaNumero,
          parcelaTotal: i.parcelaTotal,
          categoria: i.categoriaItem,
          lancamentoId: null,
          status: 'PENDENTE',
          pontuacao: null,
          decisaoUsuario: false,
          nota: null,
        }),
      ),
    );

    const itens = await faturas.itens(id);
    const candidatos = await candidatosDaFatura(
      this.deps,
      cx,
      usuarioId,
      {
        id,
        meioPagamentoId: e.meioPagamentoId,
        competencia: e.competencia,
      },
      true,
    );
    const casamento = casarItens(itens, candidatos, await contextoCasamento(this.deps, cx, usuarioId));
    await faturas.atualizarItens(casamento.atualizacoes);
    if (casamento.marcar.length > 0) await lancamentos.marcarConferido(casamento.marcar, true);
    return montarConferencia(this.deps, cx, usuarioId, id);
  }

  /** Cria a fatura ou, com `substituir`, troca o cabeçalho e remove os itens da aberta (RN-FAT-01). */
  private async prepararFatura(
    e: EntradaComExtracao,
    usuarioId: number,
    cx: Cx,
    faturas: RepositorioFaturas,
    cabecalho: Parameters<RepositorioFaturas['substituirCabecalho']>[1],
  ): Promise<Result<number>> {
    const existente = await faturas.buscarPorCompetencia(e.meioPagamentoId, e.competencia);
    if (existente) {
      if (existente.status === 'FECHADA') return falha(faturaJaFechada());
      if (!e.substituir) return falha(faturaExistente(existente.id));
      const travada = await faturas.buscarParaAtualizar(existente.id);
      if (!travada) return falha(faturaExistente(existente.id));
      if (travada.status === 'FECHADA') return falha(faturaJaFechada());
      const conferidos = await faturas.removerItens(existente.id);
      if (conferidos.length > 0) {
        await this.deps.lancamentos(cx, usuarioId).marcarConferido(conferidos, false);
      }
      const substituido = await faturas.substituirCabecalho(existente.id, cabecalho);
      if (!substituido.ok) return this.comDataDaCorrida(cx, usuarioId, e.hash, substituido.erro);
      return ok(existente.id);
    }
    // ADR-18: só a fatura nova consome cota; substituir uma existente não aumenta o uso do mês.
    const cota = await this.deps.guarda.garantir(cx, usuarioId, 'faturasPorMes', 1);
    if (!cota.ok) return cota;
    const historico = await this.deps.guarda.garantirHistorico(cx, usuarioId, e.competencia.toString());
    if (!historico.ok) return historico;
    const criada = await faturas.criar({
      meioPagamentoId: e.meioPagamentoId,
      competencia: e.competencia,
      ...cabecalho,
    });
    if (criada.ok) return criada;
    return this.comDataDaCorrida(cx, usuarioId, e.hash, criada.erro);
  }

  /** Corrida com outra importação do mesmo PDF (violação de unicidade do hash): a mensagem leva a data dela. */
  private async comDataDaCorrida(
    cx: Cx,
    usuarioId: number,
    hash: string,
    erro: ErroDeNegocio,
  ): Promise<Result<never>> {
    if (erro.code !== 'FATURA_JA_IMPORTADA') return falha(erro);
    return falha((await this.jaImportada(cx, usuarioId, hash)) ?? erro);
  }
}
