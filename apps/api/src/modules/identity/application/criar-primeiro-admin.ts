import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { permitirAnonimo } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { EmailAddress, ErroDeNegocio, falha, ok, type Result } from '../../../shared-kernel';
import { adminJaExiste } from '../domain/erros';
import { validarSenha } from '../domain/senha';
import { CasoDeUsoIdentity } from './deps';

type Entrada = { email: string; nome: string; senha: string; forcar: boolean };

/** Bootstrap do primeiro administrador; usado só pela CLI (sem rota HTTP). */
export class CriarPrimeiroAdmin<Cx> extends CasoDeUsoIdentity<Entrada, { usuarioId: number }, Cx> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  protected override async executar(
    entrada: Entrada,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<{ usuarioId: number }>> {
    const repos = this.deps.repos(cx);
    // Qualquer status: um admin bloqueado ainda conta como "já existe" (use --forcar).
    if (!entrada.forcar && (await repos.usuarios.existeAdmin())) return falha(adminJaExiste());
    const email = EmailAddress.criar(entrada.email);
    if (!email.ok) return email;
    const nome = entrada.nome.trim();
    if (nome.length < 1 || nome.length > 120) {
      return falha(
        new ErroDeNegocio('VALIDACAO', 'NOME_INVALIDO', 'O nome precisa ter de 1 a 120 caracteres.', {
          erros: [{ campo: 'nome', mensagem: 'O nome precisa ter de 1 a 120 caracteres.' }],
        }),
      );
    }
    const valida = validarSenha(entrada.senha);
    if (!valida.ok) return valida;

    const criado = await repos.usuarios.criar({
      email: email.valor.valor,
      nome,
      senhaHash: await this.deps.hasher.gerar(entrada.senha),
      papel: 'ADMIN',
    });
    if (!criado.ok) return criado;
    await this.deps.onboarding.garantir(cx, criado.valor, nome);
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.ADMIN_BOOTSTRAP,
      atorId: null,
      alvoId: criado.valor,
      entidade: 'usuario',
      entidadeId: criado.valor,
      detalhe: { forcar: entrada.forcar },
    });
    return ok({ usuarioId: criado.valor });
  }
}
