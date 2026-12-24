import { describe, expect, test } from 'bun:test';
import { copyFile, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aplicarMigracoes } from '../../../src/infra/postgres/migrador';
import { criarPool } from '../../../src/infra/postgres/pool';
import { obterBancoDeTeste } from '../../support/postgres';

const MIGRACOES = join(import.meta.dir, '../../../../../db/migrations');
const TABELAS = [
  'assinatura_gateway',
  'aviso_cobranca',
  'cobranca',
  'configuracao_cobranca',
  'cupom',
  'cupom_uso',
  'evento_gateway',
  'tarefa_gateway',
];

describe('T2-O7: migração 013 sobre dados da 012 e caminho de volta', () => {
  test('T2-O7 CA-M01: ninguém muda de plano, limite ou situação; a cortesia vira CORTESIA; o caminho de volta restaura a 012', async () => {
    const { url, pool } = await obterBancoDeTeste();
    const nome = `migracao_${crypto.randomUUID().slice(0, 8)}`;
    await pool.query(`CREATE DATABASE ${nome}`);
    const alvo = criarPool(url.replace(/\/[^/]+$/, `/${nome}`), { max: 2 });
    const dir = await mkdtemp(join(tmpdir(), 'migracao-'));
    try {
      const todas = (await readdir(MIGRACOES)).filter((f) => f.endsWith('.sql')).sort();
      for (const a of todas.filter((f) => f < '013')) await copyFile(join(MIGRACOES, a), join(dir, a));
      await aplicarMigracoes(alvo, dir);
      await alvo.query(
        "INSERT INTO usuario (email, nome, senha_hash) VALUES ('a@teste.dev', 'A', 'h'), ('b@teste.dev', 'B', 'h')",
      );
      await alvo.query(`INSERT INTO assinatura (usuario_id, plano_id, limites_extra)
        SELECT u.id, p.id, '{"etiquetas":7}' FROM usuario u, plano p WHERE u.email = 'a@teste.dev' AND p.codigo = 'FUNDADOR'`);
      await alvo.query(`INSERT INTO assinatura (usuario_id, plano_id, fim_em, plano_apos_fim_id)
        SELECT u.id, p.id, '2027-03-01T00:00:00Z', g.id FROM usuario u, plano p, plano g
         WHERE u.email = 'b@teste.dev' AND p.codigo = 'PESSOAL' AND g.codigo = 'GRATUITO'`);
      const retrato = async () => ({
        assinaturas: (
          await alvo.query(
            'SELECT usuario_id, plano_id, status, limites_extra, fim_em, plano_apos_fim_id FROM assinatura ORDER BY 1',
          )
        ).rows,
        planos: (await alvo.query('SELECT id, codigo, ativo, padrao, limites FROM plano ORDER BY 1')).rows,
      });
      const antes = await retrato();

      const arquivo = todas.find((f) => f.startsWith('013_')) as string;
      await copyFile(join(MIGRACOES, arquivo), join(dir, arquivo));
      await aplicarMigracoes(alvo, dir);

      expect(await retrato()).toEqual(antes);
      const origens = await alvo.query(
        'SELECT origem, gratis_ate IS NOT DISTINCT FROM fim_em AS igual, pago_ate FROM assinatura ORDER BY usuario_id',
      );
      expect(origens.rows).toEqual([
        { origem: 'PADRAO', igual: true, pago_ate: null },
        { origem: 'CORTESIA', igual: true, pago_ate: null },
      ]);
      expect((await alvo.query('SELECT DISTINCT preco_mensal, funcionalidades FROM plano')).rows).toEqual([
        { preco_mensal: null, funcionalidades: '{}' },
      ]);
      expect(
        (
          await alvo.query(
            'SELECT venda_ativa, dias_teste, dias_carencia, plano_teste_id FROM configuracao_cobranca',
          )
        ).rows,
      ).toEqual([{ venda_ativa: false, dias_teste: 14, dias_carencia: 7, plano_teste_id: null }]);
      const existentes = async () =>
        (
          await alvo.query<{ t: string }>(
            'SELECT table_name AS t FROM information_schema.tables WHERE table_name = ANY($1) ORDER BY 1',
            [TABELAS],
          )
        ).rows.map((l) => l.t);
      expect(await existentes()).toEqual(TABELAS);

      const cabecalho = (await readFile(join(MIGRACOES, arquivo), 'utf8')).split('CREATE TABLE')[0] as string;
      const volta = [...cabecalho.matchAll(/^--\s+((?:DROP|ALTER|DELETE)[^;]*;)$/gm)]
        .map((m) => m[1])
        .join('\n');
      await alvo.query(volta);
      expect(await existentes()).toEqual([]);
      expect(await retrato()).toEqual(antes);
      expect((await alvo.query('SELECT max(versao) AS v FROM schema_version')).rows).toEqual([{ v: 12 }]);
      const colunas = await alvo.query(
        "SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name IN ('plano','assinatura') AND column_name IN ('preco_mensal','funcionalidades','origem','gratis_ate','pago_ate','renovacao_cancelada_em','teste_usado_em')",
      );
      expect(colunas.rows).toEqual([{ n: 0 }]);
    } finally {
      await rm(dir, { recursive: true, force: true });
      await alvo.end();
      await pool.query(`DROP DATABASE IF EXISTS ${nome}`);
    }
  });
});
