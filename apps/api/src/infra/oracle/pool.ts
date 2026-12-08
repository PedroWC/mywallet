import oracledb from 'oracledb';
import { parseDatabaseUrl } from './conexao';

export type Pool = oracledb.Pool;

export async function criarPool(url: string, opcoes: { min?: number; max?: number } = {}): Promise<Pool> {
  oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
  oracledb.autoCommit = false;
  const { user, password, connectString } = parseDatabaseUrl(url);
  return oracledb.createPool({
    user,
    password,
    connectString,
    poolMin: opcoes.min ?? 1,
    poolMax: opcoes.max ?? 10,
  });
}
