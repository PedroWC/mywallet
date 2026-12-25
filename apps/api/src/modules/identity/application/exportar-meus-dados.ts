import type { ExportacaoDadosDto, SecaoExportacao } from '@extrato/shared';
import { ACOES_AUDITORIA, type Auditor } from '../../../application/auditoria';
import { exigirAutenticado } from '../../../application/autorizacao';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import type { ContextoExecucao } from '../../../application/contexto';
import { dataNoFuso, FUSO_PADRAO, falha, ok, type Result } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import { CasoDeUsoIdentity, type DepsIdentity } from './deps';

/**
 * Seções do JSON, uma por tabela financeira própria do usuário (cada módulo exporta as suas pela
 * porta `ExportadorDeDados`). Ficam de fora, de propósito:
 * - convites, refresh tokens e links de redefinição: credenciais e controle de acesso, não dados
 *   do usuário (e trazem hashes de token). Os tokens de API entram só como metadados (`tokensApi`);
 * - `idempotencia`: chave técnica de repetição de requisição;
 * - `auditoria`: trilha de segurança do sistema, não conteúdo do usuário;
 * - hashes e campos normalizados (`hash_arquivo` de fatura e importação, `estabelecimento_normalizado`,
 *   `descricao_normalizada`, `chave_importacao`) e `mapeamento`/`relatorio` da importação: dados
 *   internos de busca e deduplicação.
 */
const SECOES: readonly SecaoExportacao[] = [
  'preferencias',
  'meiosPagamento',
  'responsaveis',
  'categorias',
  'veiculos',
  'abastecimentos',
  'lancamentos',
  'lancamentosExcluidos',
  'divisoes',
  'etiquetas',
  'vinculosEtiqueta',
  'recorrencias',
  'parcelamentos',
  'faturas',
  'acertos',
  'metasReserva',
  'tetosCategoria',
  'importacoes',
  'tokensApi',
  'assinatura',
  'cobrancas',
  'aceitesTermos',
];

export type ExportacaoGerada = { dados: ExportacaoDadosDto; nomeArquivo: string };

/**
 * Exportação dos dados do próprio usuário (HU-27 #1, RF-CFG-02). Só o `usuarioId` do contexto.
 *
 * Exceção deliberada à regra "uma transação por caso de uso": a auditoria
 * `CONTA_DADOS_EXPORTADOS` (registro de segurança, não dado de negócio) é gravada antes, numa UoW
 * curta própria, e registra a tentativa mesmo que a leitura falhe. A leitura roda noutra UoW com
 * `REPEATABLE READ, READ ONLY` como primeira instrução: retrato único de todas as seções, sem
 * gravação e, portanto, sem falha de serialização.
 */
export class ExportarMeusDados<Cx> extends CasoDeUsoIdentity<undefined, ExportacaoGerada, Cx> {
  constructor(
    private readonly uowAuditoria: UnidadeDeTrabalho<Cx>,
    auditorDe: (cx: Cx) => Auditor,
    deps: DepsIdentity<Cx>,
  ) {
    super(uowAuditoria, auditorDe, deps);
  }

  protected override autorizar(_entrada: undefined, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  override async rodar(entrada: undefined, ctx: ContextoExecucao): Promise<Result<ExportacaoGerada>> {
    const autorizado = this.autorizar(entrada, ctx);
    if (!autorizado.ok) return autorizado;
    const auditado = await this.uowAuditoria.executar((cx) => this.registrarTentativa(cx, ctx));
    if (!auditado.ok) return auditado;
    return super.rodar(entrada, ctx);
  }

  private async registrarTentativa(cx: Cx, ctx: ContextoExecucao): Promise<Result<void>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    const u = await this.deps.repos(cx).usuarios.buscarPorId(ctx.usuarioId);
    if (!u) return falha(sessaoInvalida());
    await this.auditar(cx, ctx, { acao: ACOES_AUDITORIA.CONTA_DADOS_EXPORTADOS, atorId: u.id, alvoId: u.id });
    return ok(undefined);
  }

  protected override async executar(
    _entrada: undefined,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<ExportacaoGerada>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    const repos = this.deps.repos(cx);
    await repos.transacao.tornarSomenteLeitura();
    const u = await repos.usuarios.buscarPorId(ctx.usuarioId);
    if (!u) return falha(sessaoInvalida());

    const dados = Object.fromEntries(SECOES.map((s) => [s, [] as unknown[]])) as Record<
      SecaoExportacao,
      unknown[]
    >;
    for (const modulo of this.deps.dadosDoUsuario) {
      const parte = await modulo.exportar(cx, u.id);
      for (const [secao, itens] of Object.entries(parte) as [SecaoExportacao, unknown[] | undefined][]) {
        if (itens) dados[secao] = itens;
      }
    }

    // ADR-15: os tokens de API entram sem o segredo e sem o hash (só metadados).
    dados.tokensApi = (await repos.tokensApi.listarDoUsuario(u.id)).map((t) => ({
      id: t.id,
      nome: t.nome,
      prefixo: t.prefixo,
      escopos: t.escopos,
      expiraEm: t.expiraEm.toISOString(),
      revogadoEm: t.revogadoEm?.toISOString() ?? null,
      ultimoUsoEm: t.ultimoUsoEm?.toISOString() ?? null,
      criadoEm: t.criadoEm.toISOString(),
    }));

    // T2-O6 (RN-TER-01): o que a pessoa aceitou e quando.
    dados.aceitesTermos = (await repos.aceites.listarDoUsuario(u.id)).map((a) => ({
      tipo: a.tipo,
      versao: a.versao,
      aceitoEm: a.aceitoEm.toISOString(),
    }));

    // ADR-18: plano e assinatura do próprio usuário (limites efetivos, sem dado de outra pessoa).
    const agora0 = this.deps.relogio.agora();
    const situacao = await repos.planos.situacao(u.id, agora0);
    const assinatura = await repos.planos.buscarAssinatura(u.id);
    dados.assinatura = [
      {
        plano: situacao.planoCodigo,
        status: situacao.status,
        limites: situacao.limites,
        limitesExtra: assinatura?.limitesExtra ?? {},
        origem: situacao.prazo.origem,
        cortesiaAte: situacao.prazo.cortesiaAte?.toISOString() ?? null,
        testeAte: situacao.prazo.testeAte?.toISOString() ?? null,
        pagoAte: situacao.prazo.pagoAte?.toISOString() ?? null,
      },
    ];

    const agora = this.deps.relogio.agora();
    const fuso = (dados.preferencias[0] as { fuso?: string } | undefined)?.fuso ?? FUSO_PADRAO;
    return ok({
      dados: {
        formato: 'extrato-meus-dados',
        versao: 1,
        geradoEm: agora.toISOString(),
        valoresEm: 'centavos',
        conta: { nome: u.nome, email: u.email, papel: u.papel, criadoEm: u.criadoEm.toISOString() },
        dados,
      },
      nomeArquivo: `extrato-meus-dados-${dataNoFuso(agora, fuso)}.json`,
    });
  }
}
