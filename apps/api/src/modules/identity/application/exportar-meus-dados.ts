import type { ExportacaoDadosDto, SecaoExportacao } from '@extrato/shared';
import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import { CasoDeUsoIdentity } from './deps';

const SECOES: readonly SecaoExportacao[] = [
  'preferencias',
  'meiosPagamento',
  'responsaveis',
  'categorias',
  'lancamentos',
  'recorrencias',
  'parcelamentos',
  'faturas',
  'acertos',
  'metasReserva',
  'importacoes',
];

/**
 * Exportação dos dados do próprio usuário (HU-27 #1, RF-CFG-02). Só o `usuarioId` do contexto;
 * cada módulo exporta as próprias tabelas pela porta `ExportadorDeDados`. A transação é
 * SERIALIZABLE (retrato único de todas as seções; READ ONLY impediria gravar a auditoria).
 */
export class ExportarMeusDados<Cx> extends CasoDeUsoIdentity<undefined, ExportacaoDadosDto, Cx> {
  protected override autorizar(_entrada: undefined, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    _entrada: undefined,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<ExportacaoDadosDto>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    const repos = this.deps.repos(cx);
    await repos.transacao.tornarSerializavel();
    const u = await repos.usuarios.buscarPorId(ctx.usuarioId);
    if (!u) return falha(sessaoInvalida());
    // Gravação logo no início do retrato: menos chance de ORA-08177 (a UoW repete se vier).
    // Se a leitura falhar, o rollback desfaz a auditoria junto.
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.CONTA_DADOS_EXPORTADOS,
      atorId: u.id,
      alvoId: u.id,
    });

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

    return ok({
      formato: 'extrato-meus-dados',
      versao: 1,
      geradoEm: this.deps.relogio.agora().toISOString(),
      valoresEm: 'centavos',
      conta: { nome: u.nome, email: u.email, papel: u.papel, criadoEm: u.criadoEm.toISOString() },
      dados,
    });
  }
}
