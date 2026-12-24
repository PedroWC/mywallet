import { PERMISSOES, type Permissao } from '@extrato/shared';
import { useSessao } from '../auth/ProvedorSessao';

/**
 * RN-PAP-01: o que a sessão pode fazer na administração. Só decide o que a interface oferece; quem autoriza é a API,
 * que relê o papel a cada pedido.
 */
export function usePermissoes(): { pode(p: Permissao): boolean; administra: boolean } {
  const sessao = useSessao();
  const permissoes = sessao.status === 'autenticado' ? PERMISSOES[sessao.usuario.papel] : [];
  return { pode: (p) => permissoes.includes(p), administra: permissoes.length > 0 };
}
