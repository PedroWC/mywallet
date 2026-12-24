import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import { ok, prazoEfetivo, type Result } from '../../../shared-kernel';
import { limitesDoToken } from '../domain/limites-token';
import { CasoDeUsoIdentity } from './deps';
import { resumoDoUsuario, type UsuarioResumoAdmin } from './resumo-usuario';

/** HU-05 #4 / RN-USR-08. */
export class ListarUsuarios<Cx> extends CasoDeUsoIdentity<undefined, UsuarioResumoAdmin[], Cx> {
  protected override autorizar(_entrada: undefined, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'CONTAS_VER');
  }

  protected override async executar(
    _entrada: undefined,
    _ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<UsuarioResumoAdmin[]>> {
    const repo = this.deps.repos(cx).usuarios;
    const planos = this.deps.repos(cx).planos;
    // Sequencial: todas as leituras usam a mesma conexão da transação.
    const usuarios = await repo.listar();
    const ajustes = await repo.listarAjustesDeLimitesToken();
    const assinaturas = await planos.assinaturasDeTodos();
    const usos = await planos.usoDeTodos();
    const padrao = (await planos.listar()).find((p) => p.padrao);
    const agora = this.deps.relogio.agora();
    return ok(
      usuarios.map((u) => {
        const ajuste = ajustes.get(u.id) ?? { porMinuto: null, porDia: null };
        const efetivo = limitesDoToken({
          papel: u.papel,
          limiteTokenMinuto: ajuste.porMinuto,
          limiteTokenDia: ajuste.porDia,
        });
        const a = assinaturas.get(u.id);
        const uso = usos.get(u.id) ?? {
          lancamentosPorMes: 0,
          faturasPorMes: 0,
          meiosPagamento: 0,
          responsaveis: 0,
          veiculos: 0,
          recorrencias: 0,
          etiquetas: 0,
          tokensApi: 0,
        };
        const prazo = prazoEfetivo(
          {
            origem: a?.origem ?? 'PADRAO',
            fimEm: a?.fimEm ?? null,
            pagoAte: a?.pagoAte ?? null,
            renovacaoCanceladaEm: a?.renovacaoCanceladaEm ?? null,
            temVolta: (a?.planoAposFim ?? null) !== null,
          },
          agora,
        );
        // O plano efetivo, não o gravado: reenviar o plano vencido o tornaria permanente (RN-PLA-06).
        const gravado = a && { id: a.planoId, codigo: a.planoCodigo, nome: a.planoNome };
        const plano = (prazo.venceu ? a?.planoAposFim : gravado) ?? {
          id: padrao?.id ?? 0,
          codigo: padrao?.codigo ?? 'FUNDADOR',
          nome: padrao?.nome ?? 'Fundador',
        };
        return {
          ...resumoDoUsuario(u),
          limitesToken: { efetivo, ajuste },
          assinatura: {
            plano,
            status: a?.status ?? 'ATIVA',
            limitesExtra: a?.limitesExtra ?? {},
            prazo,
            uso,
          },
        };
      }),
    );
  }
}
