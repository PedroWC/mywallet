import type { Pool } from '../../src/infra/postgres/pool';
import { cadastrosBasicos, inserirLancamentoDireto } from './lancamentos';
import { executar, inserir } from './postgres';
import { criarUsuarioDeTeste } from './usuarios';

/** Conta com cadastros próprios e, por padrão, os dois lembretes ligados. */
export async function contaComLembretes(
  pool: Pool,
  o: { faturas?: boolean; fixos?: boolean; fuso?: string; status?: 'ATIVO' | 'BLOQUEADO' } = {},
) {
  const u = await criarUsuarioDeTeste(pool, o.status ? { status: o.status } : {});
  const { titularId, contaPropriaId } = await cadastrosBasicos(pool, u.id);
  await executar(
    pool,
    'UPDATE parametro_usuario SET lembrar_faturas = :fa, lembrar_fixos = :fi, fuso = :fuso WHERE usuario_id = :u',
    { fa: o.faturas ?? true, fi: o.fixos ?? true, fuso: o.fuso ?? 'America/Campo_Grande', u: u.id },
  );
  const usar = (meioId: number, data: string) =>
    inserirLancamentoDireto(pool, u.id, {
      meioId,
      responsavelId: titularId,
      data,
      valor: 98765,
      estabelecimento: 'Padaria Sigilosa',
    });
  return {
    ...u,
    debitoId: contaPropriaId,
    usar,
    /** Cartão de crédito, com um lançamento em `usadoEm` (`null` = nunca usado). */
    async cartao(nome: string, dia: number, usadoEm: string | null, ativo = true): Promise<number> {
      const id = await inserir(
        pool,
        `INSERT INTO meio_pagamento (usuario_id, nome, tipo, dia_fechamento, dia_vencimento, ativo)
         VALUES (:u, :nome, 'CREDITO', 1, :dia, :ativo)`,
        { u: u.id, nome, dia, ativo },
      );
      if (usadoEm) await usar(id, usadoEm);
      return id;
    },
    fatura(meioId: number, venceEm: string | null): Promise<number> {
      return inserir(
        pool,
        `INSERT INTO fatura (usuario_id, meio_pagamento_id, competencia, data_vencimento, total_fatura, metodo_extracao, hash_arquivo)
         VALUES (:u, :m, date_trunc('month', COALESCE(:v::date, '2020-01-01'))::date, :v::date, 987.65, 'PARSER', :h)`,
        { u: u.id, m: meioId, v: venceEm, h: crypto.randomUUID().replaceAll('-', '').padEnd(64, '0') },
      );
    },
    fixo(
      descricao: string,
      dia: number,
      f: { meioId?: number; tipo?: string; ativa?: boolean; inicio?: string; fim?: string | null } = {},
    ): Promise<number> {
      return inserir(
        pool,
        `INSERT INTO recorrencia (usuario_id, descricao, estabelecimento, tipo, valor_padrao, dia_mes,
           meio_pagamento_id, responsavel_id, ativa, inicio_competencia, fim_competencia)
         VALUES (:u, :d, 'Imobiliaria Sigilosa', :t, 987.65, :dia, :m, :r, :a, :i::date, :f::date)`,
        {
          u: u.id,
          d: descricao,
          t: f.tipo ?? 'DESPESA',
          dia,
          m: f.meioId ?? contaPropriaId,
          r: titularId,
          a: f.ativa ?? true,
          i: f.inicio ?? '2026-01-01',
          f: f.fim ?? null,
        },
      );
    },
  };
}
