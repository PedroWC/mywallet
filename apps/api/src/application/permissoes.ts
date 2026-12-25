import { PERMISSOES, type Permissao } from '@extrato/shared';
import { ErroDeNegocio, falha, ok, type Result } from '../shared-kernel';
import type { EventoAuditoria } from './auditoria';
import { exigirAutenticado } from './autorizacao';
import type { ContextoExecucao, Papel } from './contexto';

export { PERMISSOES, type Permissao };

export const acessoNegado = () => new ErroDeNegocio('PROIBIDO', 'ACESSO_NEGADO', 'Acesso negado.');

export function exigirPermissao(ctx: ContextoExecucao, permissao: Permissao): Result<void> {
  const autenticado = exigirAutenticado(ctx);
  if (!autenticado.ok) return autenticado;
  return ctx.papel !== null && PERMISSOES[ctx.papel].includes(permissao)
    ? ok(undefined)
    : falha(acessoNegado());
}

/**
 * RN-PAP-02: quem não é ADMIN só age sobre conta USER, o que também o impede de agir sobre a própria. Chame com o
 * papel do alvo já travado e antes de qualquer outra resposta, para a recusa não revelar o estado da conta.
 */
export function exigirAlvoPermitido(ctx: ContextoExecucao, papelDoAlvo: Papel): Result<void> {
  return ctx.papel === 'ADMIN' || papelDoAlvo === 'USER' ? ok(undefined) : falha(acessoNegado());
}

/** Papel de quem agiu, gravado no evento: o papel da conta pode mudar depois (CA-P08). */
export function comPapelDoAtor(ctx: ContextoExecucao, evento: EventoAuditoria): EventoAuditoria {
  if (ctx.papel === null || ctx.papel === 'USER') return evento;
  return { ...evento, detalhe: { ...evento.detalhe, papelDoAtor: ctx.papel } };
}
