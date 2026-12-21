import { expect, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

type Cadastros = {
  meios: { id: number }[];
  responsaveis: { id: number }[];
};

test('CA-05, CA-13, CA-18: cria o token na tela, lança pela API com ele e revoga', async ({ page }) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);
  await page.goto('/mais/configuracoes/agentes');

  const secao = page.getByRole('region', { name: 'Acesso para agentes' });
  await secao.getByLabel('Nome do token').fill('E2E agente');
  await verificarAcessibilidade(page);
  await secao.getByRole('button', { name: 'Criar token' }).click();

  const campo = secao.getByLabel('Seu token (aparece só agora)');
  await expect(campo).toBeFocused();
  const token = await campo.inputValue();
  expect(token).toMatch(/^ext_[A-Za-z0-9_-]{43}$/);
  await verificarAcessibilidade(page);

  // O token vale só nas rotas de /agente: lê os cadastros e cria um lançamento com ele.
  const auth = { Authorization: `Bearer ${token}` };
  const lista = await page.request.get('/api/v1/agente/cadastros', { headers: auth });
  expect(lista.status()).toBe(200);
  const cadastros = (await lista.json()) as Cadastros;
  const unico = `Agente E2E ${Date.now()}`;
  const criado = await page.request.post('/api/v1/agente/lancamentos', {
    headers: { ...auth, 'Idempotency-Key': `e2e-${Date.now()}` },
    data: {
      valor: 1234,
      estabelecimento: unico,
      meioPagamentoId: cadastros.meios[0]?.id,
      responsavelId: cadastros.responsaveis[0]?.id,
    },
  });
  expect(criado.status()).toBe(201);
  expect(((await criado.json()) as { origem: string }).origem).toBe('AGENTE');
  // E em nenhuma outra rota.
  expect((await page.request.get('/api/v1/lancamentos', { headers: auth })).status()).toBe(401);

  // O app mostra o lançamento do agente.
  await secao.getByRole('button', { name: 'Já guardei, concluir' }).click();
  await expect(secao.getByLabel('Seu token (aparece só agora)')).toHaveCount(0);
  const item = secao.getByRole('listitem').filter({ hasText: 'E2E agente' });
  await expect(item).toContainText('Ativo');
  await expect(item).toContainText('ext_');

  // Revogar vale na hora.
  await item.getByRole('button', { name: 'Revogar' }).click();
  await item.getByRole('button', { name: 'Sim, revogar' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Token revogado.' })).toBeVisible();
  await expect(item).toContainText('Revogado');
  const depois = await page.request.get('/api/v1/agente/cadastros', { headers: auth });
  expect(depois.status()).toBe(401);
  await verificarAcessibilidade(page);
});
