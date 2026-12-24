import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar } from '../../../infra/postgres/linhas';
import type { PortasDeLembrete } from '../domain/portas';

/** Manutenção: percorre todas as contas, sem `usuario_id` do pedido, e só lê id, fuso, escolha e e-mail. */
export const contasPostgres: Pick<PortasDeLembrete<Conexao>, 'contas' | 'emailDaConta'> = {
  async contas(cx, depoisDe, limite) {
    const linhas = await consultar<{
      id: number;
      fuso: string;
      lembrar_faturas: boolean;
      lembrar_fixos: boolean;
    }>(
      cx,
      `SELECT u.id, p.fuso, p.lembrar_faturas, p.lembrar_fixos
       FROM usuario u
       JOIN parametro_usuario p ON p.usuario_id = u.id
       LEFT JOIN assinatura a ON a.usuario_id = u.id
       WHERE u.id > $1 AND u.status = 'ATIVO' AND a.status IS DISTINCT FROM 'CANCELADA'
         AND (p.lembrar_faturas OR p.lembrar_fixos)
       ORDER BY u.id LIMIT $2`,
      [depoisDe, limite],
    );
    return linhas.map((l) => ({
      usuarioId: l.id,
      fuso: l.fuso,
      faturas: l.lembrar_faturas,
      fixos: l.lembrar_fixos,
    }));
  },

  async emailDaConta(cx, usuarioId) {
    const [l] = await consultar<{ email: string }>(cx, 'SELECT email FROM usuario WHERE id = $1', [
      usuarioId,
    ]);
    return l?.email ?? null;
  },
};
