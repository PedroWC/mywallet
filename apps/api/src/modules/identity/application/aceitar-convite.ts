import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { permitirAnonimo } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { conviteInvalido } from '../domain/erros';
import { validarSenha } from '../domain/senha';
import { buscarConviteValido } from './consultar-convite';
import { CasoDeUsoIdentity } from './deps';
import { emitirSessao, type SessaoEmitida } from './sessao';

type Entrada = { token: string; nome: string; senha: string; userAgent: string | null };

/** HU-04 #2-#4: cria `usuario` + `parametro_usuario` e o onboarding financeiro na mesma transação (RNF-20). */
export class AceitarConvite<Cx> extends CasoDeUsoIdentity<Entrada, SessaoEmitida, Cx> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  protected override async executar(
    entrada: Entrada,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<SessaoEmitida>> {
    const repos = this.deps.repos(cx);
    const agora = this.deps.relogio.agora();
    const convite = await buscarConviteValido(repos, this.deps.tokens.hash(entrada.token), agora);
    if (!convite) return falha(conviteInvalido());
    const valida = validarSenha(entrada.senha);
    if (!valida.ok) return valida;

    const criado = await repos.usuarios.criar({
      email: convite.email,
      nome: entrada.nome.trim(),
      senhaHash: await this.deps.hasher.gerar(entrada.senha),
      papel: convite.papel,
    });
    // Aceite paralelo do mesmo token: o perdedor esbarra no e-mail único; para ele o convite é inválido.
    if (!criado.ok)
      return falha(criado.erro.code === 'EMAIL_JA_CADASTRADO' ? conviteInvalido() : criado.erro);
    // Se outro aceite marcou o convite antes, falhar aqui desfaz o usuário (rollback da UoW).
    if (!(await repos.convites.marcarUsado(convite.id, criado.valor, agora))) return falha(conviteInvalido());

    await this.deps.onboarding.garantir(cx, criado.valor, entrada.nome.trim());
    await this.deps.cobranca.iniciarTeste(cx, criado.valor, agora);

    const sessao = await emitirSessao(
      repos,
      this.deps,
      { id: criado.valor, nome: entrada.nome.trim(), email: convite.email, papel: convite.papel },
      this.deps.tokens.novaFamilia(),
      { userAgent: entrada.userAgent, ip: ctx.ip ?? null },
    );
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.CONVITE_ACEITO,
      atorId: criado.valor,
      alvoId: criado.valor,
      entidade: 'convite',
      entidadeId: convite.id,
    });
    return ok(sessao);
  }
}
