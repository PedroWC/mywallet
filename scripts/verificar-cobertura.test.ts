import { describe, expect, test } from 'bun:test';
import { juntarLcov } from './verificar-cobertura';

describe('juntarLcov (T2-O1 CA-16)', () => {
  test('soma os acertos da mesma linha entre relatórios; linha sem acerto em nenhum fica descoberta', () => {
    const unidade = 'SF:apps/api/src/a/domain/x.ts\nDA:1,1\nDA:2,0\nDA:3,0\nend_of_record\n';
    const integracao = 'SF:apps/api/src/a/domain/x.ts\nDA:1,0\nDA:2,4\nDA:3,0\nend_of_record\n';
    const juntos = juntarLcov([unidade, integracao]);
    const linhas = juntos.get('apps/api/src/a/domain/x.ts') as Map<number, number>;
    expect([...linhas.entries()]).toEqual([
      [1, 1],
      [2, 4],
      [3, 0],
    ]);
  });
});
