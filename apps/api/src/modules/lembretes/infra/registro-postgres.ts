import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar } from '../../../infra/postgres/linhas';
import type { PortasDeLembrete } from '../domain/portas';

const chave = (tipo: string, referenciaId: number, referenteA: string) =>
  `${tipo}:${referenciaId}:${referenteA}`;

export const registroPostgres: Pick<PortasDeLembrete<Conexao>, 'registrar'> = {
  async registrar(cx, usuarioId, v, agora) {
    if (v.length === 0) return [];
    // A ordem fixa evita que duas instâncias gravando as mesmas linhas travem uma à outra.
    const novas = await consultar<{ tipo: string; referencia_id: number; referente_a: string }>(
      cx,
      `INSERT INTO lembrete_enviado (usuario_id, tipo, referencia_id, referente_a, criado_em)
       SELECT $1, x.tipo, x.referencia_id, to_date(x.referente_a, 'YYYY-MM-DD'), $5
       FROM unnest($2::text[], $3::int[], $4::text[]) AS x (tipo, referencia_id, referente_a)
       ORDER BY x.tipo, x.referencia_id, x.referente_a
       ON CONFLICT DO NOTHING
       RETURNING tipo, referencia_id, to_char(referente_a, 'YYYY-MM-DD') AS referente_a`,
      [usuarioId, v.map((i) => i.tipo), v.map((i) => i.referenciaId), v.map((i) => i.referenteA), agora],
    );
    const gravadas = new Set(novas.map((l) => chave(l.tipo, l.referencia_id, l.referente_a)));
    return v.filter((i) => gravadas.has(chave(i.tipo, i.referenciaId, i.referenteA)));
  },
};
