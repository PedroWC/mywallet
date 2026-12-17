import type { Pool } from '../../src/infra/postgres/pool';
import { inserir } from './postgres';

type Parametros = Partial<{
  tipo: 'DESPESA' | 'RECEITA' | 'ESTORNO' | 'APORTE_RESERVA';
  data: string;
  valor: number;
  estabelecimento: string;
  meioId: number;
  responsavelId: number;
  categoriaId: number | null;
  conferido: boolean;
  aConfirmar: boolean;
}>;

/** Insere um lançamento por SQL direto (sem passar pelo repositório). Competência = mês da data. */
export async function inserirLancamentoDireto(
  pool: Pool,
  usuarioId: number,
  p: Parametros & { meioId: number; responsavelId: number },
): Promise<number> {
  const data = p.data ?? '2026-12-10';
  const estabelecimento = p.estabelecimento ?? 'Comper';
  return inserir(
    pool,
    `INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, estabelecimento,
       estabelecimento_normalizado, valor, meio_pagamento_id, responsavel_id, categoria_id,
       a_confirmar, conferido)
     VALUES (:usuarioId, :tipo, TO_DATE(:data, 'YYYY-MM-DD'), date_trunc('month', TO_DATE(:data, 'YYYY-MM-DD'))::date,
       :estab, :norm, :valor::numeric / 100, :meioId, :responsavelId, :categoriaId, :aConfirmar, :conferido)`,
    {
      usuarioId,
      tipo: p.tipo ?? 'DESPESA',
      data,
      estab: estabelecimento,
      norm: estabelecimento.trim().toLowerCase(),
      valor: p.valor ?? 1000,
      meioId: p.meioId,
      responsavelId: p.responsavelId,
      categoriaId: p.categoriaId ?? null,
      aConfirmar: p.aConfirmar ?? false,
      conferido: p.conferido ?? false,
    },
  );
}

/** Titular, Conta própria, crédito (fecha 10, vence 17) e categoria Mercado, por SQL direto. */
export async function cadastrosBasicos(
  pool: Pool,
  usuarioId: number,
): Promise<{ titularId: number; contaPropriaId: number; creditoId: number; mercadoId: number }> {
  const titularId = await inserir(
    pool,
    'INSERT INTO responsavel (usuario_id, nome, titular) VALUES (:usuarioId, :nome, true)',
    { usuarioId, nome: 'Titular' },
  );
  const contaPropriaId = await inserir(
    pool,
    `INSERT INTO meio_pagamento (usuario_id, nome, tipo) VALUES (:usuarioId, :nome, 'DEBITO')`,
    { usuarioId, nome: 'Conta própria' },
  );
  const creditoId = await inserir(
    pool,
    `INSERT INTO meio_pagamento (usuario_id, nome, tipo, dia_fechamento, dia_vencimento, emissor)
     VALUES (:usuarioId, :nome, 'CREDITO', 10, 17, 'VISA')`,
    { usuarioId, nome: 'Crédito' },
  );
  const mercadoId = await inserir(
    pool,
    'INSERT INTO categoria (usuario_id, nome) VALUES (:usuarioId, :nome)',
    { usuarioId, nome: 'Mercado' },
  );
  return { titularId, contaPropriaId, creditoId, mercadoId };
}
