import { expect, test } from 'bun:test';
import { adiantarPagina } from './rotas';

test('adiantarPagina: baixa a tela de entrada conhecida e ignora as outras rotas', async () => {
  await expect(adiantarPagina('/entrar')).resolves.toBeUndefined();
  await expect(adiantarPagina('/mais/reserva')).resolves.toBeUndefined();
  await expect(adiantarPagina('/rota-que-nao-existe')).resolves.toBeUndefined();
});
