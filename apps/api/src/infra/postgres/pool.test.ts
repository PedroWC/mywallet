import { describe, expect, test } from 'bun:test';
import { EventEmitter } from 'node:events';
import { criarPool } from './pool';

const URL = 'postgres://u:p@127.0.0.1:1/db';
const erroDoBanco = () =>
  Object.assign(new Error('senha p@ss em 10.0.0.5 detail: linha (valor 123)'), { code: '57P01' });

function comLogger() {
  const avisos: Array<[object, string]> = [];
  return { avisos, logger: { warn: (o: object, m: string) => void avisos.push([o, m]) } };
}

describe('criarPool: erros de conexão (E-01)', () => {
  test('CA-14: erro no pool ocioso vira warn com code e nome, sem a mensagem nem dados do erro', async () => {
    const { avisos, logger } = comLogger();
    const pool = criarPool(URL, { logger });
    expect(() => pool.emit('error', erroDoBanco())).not.toThrow();
    expect(avisos).toEqual([[{ code: '57P01', nome: 'Error' }, 'erro na conexao do pool']]);
    const texto = JSON.stringify(avisos);
    expect(texto).not.toContain('p@ss');
    expect(texto).not.toContain('10.0.0.5');
    expect(texto).not.toContain('detail');
    await pool.end();
  });

  test('CA-15: erro em conexão emprestada recebe o mesmo tratamento', async () => {
    const { avisos, logger } = comLogger();
    const pool = criarPool(URL, { logger });
    const cliente = new EventEmitter();
    pool.emit('connect', cliente);
    expect(() => cliente.emit('error', erroDoBanco())).not.toThrow();
    expect(avisos).toEqual([[{ code: '57P01', nome: 'Error' }, 'erro na conexao do pool']]);
    await pool.end();
  });

  test('sem logger os dois erros seguem silenciosos e não lançam', async () => {
    const pool = criarPool(URL);
    const cliente = new EventEmitter();
    pool.emit('connect', cliente);
    expect(() => pool.emit('error', erroDoBanco())).not.toThrow();
    expect(() => cliente.emit('error', erroDoBanco())).not.toThrow();
    await pool.end();
  });
});
