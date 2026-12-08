import { describe, expect, test } from 'bun:test';
import { sessaoDto } from '../../../test/utilitarios';
import { criarSessao } from './sessao';

describe('sessao.definir', () => {
  test('limpa o cache ao trocar de usuário, mas não ao renovar o mesmo', () => {
    let limpezas = 0;
    const s = criarSessao(
      async () => new Response(null),
      '/api/v1',
      () => limpezas++,
    );
    s.definir(sessaoDto('USER', 'a'));
    expect(limpezas).toBe(0);
    s.definir(sessaoDto('USER', 'b'));
    expect(limpezas).toBe(0);
    const outro = sessaoDto('USER', 'c');
    s.definir({ ...outro, usuario: { ...outro.usuario, id: '2' } });
    expect(limpezas).toBe(1);
  });
});
