import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import { falha, ok, type Result } from '../../../shared-kernel';
import {
  type ConfiguracaoCadastro,
  faltasPara,
  type ModoCadastro,
  modoEfetivo,
  type PreCondicaoDeAbertura,
} from '../domain/cadastro';
import { aberturaBloqueada } from '../domain/erros';
import type { RepositoriosIdentity } from '../domain/repositorios';
import { CasoDeUsoIdentity } from './deps';
import { condicoesDeAbertura } from './estado-do-cadastro';

export type SituacaoDoCadastro = ConfiguracaoCadastro & {
  modoEfetivo: ModoCadastro;
  contas: number;
  aguardando: number;
  /** O que falta para cada modo (D-12). */
  faltas: { listaDeEspera: PreCondicaoDeAbertura[]; aberto: PreCondicaoDeAbertura[] };
};

abstract class CasoDeConfiguracao<Entrada, Cx> extends CasoDeUsoIdentity<Entrada, SituacaoDoCadastro, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'SISTEMA');
  }

  protected async situacao(
    repos: RepositoriosIdentity,
    config: ConfiguracaoCadastro,
  ): Promise<SituacaoDoCadastro> {
    const condicoes = await condicoesDeAbertura(repos, this.deps);
    const contas = await repos.cadastro.contarContas();
    return {
      ...config,
      modoEfetivo: modoEfetivo(config, contas, condicoes),
      contas,
      aguardando: await repos.cadastro.contarAguardando(),
      faltas: {
        listaDeEspera: faltasPara('LISTA_DE_ESPERA', condicoes),
        aberto: faltasPara('ABERTO', condicoes),
      },
    };
  }
}

/** A2: `GET /admin/cadastro`. */
export class ConsultarConfiguracaoCadastro<Cx> extends CasoDeConfiguracao<undefined, Cx> {
  protected override async executar(_entrada: undefined, _ctx: ContextoExecucao, cx: Cx) {
    const repos = this.deps.repos(cx);
    return ok(await this.situacao(repos, await repos.cadastro.lerConfiguracao()));
  }
}

type Entrada = { modo: ModoCadastro; limiteUsuarios: number | null };

/** A2, D-12, RN-ABE-06: vale na próxima requisição, sem deploy. */
export class ConfigurarCadastro<Cx> extends CasoDeConfiguracao<Entrada, Cx> {
  protected override async executar(
    entrada: Entrada,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<SituacaoDoCadastro>> {
    const repos = this.deps.repos(cx);
    const antes = await repos.cadastro.travarConfiguracao();
    const faltas = faltasPara(entrada.modo, await condicoesDeAbertura(repos, this.deps));
    if (faltas.length > 0) return falha(aberturaBloqueada(faltas));
    const agora = this.deps.relogio.agora();
    await repos.cadastro.atualizarConfiguracao({ ...entrada, atualizadoPor: ctx.usuarioId }, agora);
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.CADASTRO_CONFIGURADO,
      atorId: ctx.usuarioId,
      entidade: 'configuracao_cadastro',
      detalhe: {
        antes: { modo: antes.modo, limiteUsuarios: antes.limiteUsuarios },
        depois: { modo: entrada.modo, limiteUsuarios: entrada.limiteUsuarios },
      },
    });
    return ok(await this.situacao(repos, { ...entrada, atualizadoEm: agora }));
  }
}
