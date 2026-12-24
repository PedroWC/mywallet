import { describe, expect, test } from 'bun:test';
import type { Papel } from '@extrato/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  criarFetchFalso,
  type RotasFalsas,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

const conta = (id: string, nome: string, papel: Papel) => ({
  id,
  nome,
  email: `${nome.toLowerCase()}@x.com`,
  papel,
  status: 'ATIVO',
  ultimoAcessoEm: null,
});
const USUARIOS = {
  itens: [
    conta('2', 'Bia', 'USER'),
    conta('3', 'Caio', 'ADMIN'),
    conta('4', 'Duda', 'SUPORTE'),
    conta('1', 'Ana', 'FINANCEIRO'),
  ],
};
const PLANO = {
  id: '9',
  nome: 'Pessoal',
  precoMensalCentavos: 1990,
  limites: {},
  funcionalidades: {},
};

function abrir(papel: Papel, rota: string, rotas: RotasFalsas = {}) {
  const f = criarFetchFalso({
    'GET /api/v1/admin/usuarios': () => respostaJson(200, USUARIOS),
    'GET /api/v1/admin/cobrancas': () => respostaJson(200, { itens: [], proximo: null }),
    ...rotas,
  });
  renderizarComApp(undefined, { rota, fetch: f.fetch, sessaoInicial: sessaoDto(papel) });
  return f;
}
const urls = (f: { chamadas: Request[] }) => f.chamadas.map((c) => new URL(c.url).pathname);
const acoes = () => within(screen.getByRole('list', { name: 'Ações' })).getAllByRole('button');

describe('T2-O8 administração por papel (D1, RN-PAP)', () => {
  test.each([
    ['ADMIN', ['usuarios', 'metricas', 'planos', 'cobranca', 'cadastro', 'convites', 'auditoria']],
    ['SUPORTE', ['usuarios', 'cobranca']],
    ['FINANCEIRO', ['usuarios', 'metricas', 'cobranca']],
  ] as const)('T2-O8 CA-P07: %s vê na Administração só o que pode usar', async (papel, esperado) => {
    const f = abrir(papel, '/mais/admin');
    await screen.findByRole('heading', { name: 'Admin' });
    const destinos = [...document.querySelectorAll('main a[href^="/mais/admin/"]')].map((a) =>
      a.getAttribute('href')?.replace('/mais/admin/', ''),
    );
    expect(destinos).toEqual([...esperado]);
    expect(urls(f).includes('/api/v1/admin/painel')).toBe(papel === 'ADMIN');
  });

  test.each(['SUPORTE', 'FINANCEIRO'] as const)(
    'T2-O8 CA-P07: %s encontra a Administração no Mais',
    async (p) => {
      abrir(p, '/mais');
      expect(await screen.findByRole('heading', { name: 'Administração' })).toBeTruthy();
    },
  );

  test.each([
    ['SUPORTE', 'metricas'],
    ['SUPORTE', 'planos'],
    ['SUPORTE', 'cadastro'],
    ['SUPORTE', 'convites'],
    ['SUPORTE', 'auditoria'],
    ['FINANCEIRO', 'convites'],
  ] as const)(
    'T2-O8 CA-P07: %s em /mais/admin/%s vê "Acesso negado" e nada é pedido',
    async (papel, rota) => {
      const f = abrir(papel, `/mais/admin/${rota}`);
      expect(await screen.findByRole('heading', { name: 'Acesso negado' })).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Voltar para o Mais' }).getAttribute('href')).toBe('/mais');
      expect(urls(f).some((u) => u.includes('/admin/'))).toBe(false);
    },
  );

  test('T2-O8 CA-P07: SUPORTE só tem ações em conta comum, e só as de atendimento', async () => {
    abrir('SUPORTE', '/mais/admin/usuarios');
    fireEvent.click(await screen.findByRole('button', { name: 'Ações de Bia' }));
    expect(acoes().map((b) => b.textContent)).toEqual(['Bloquear', 'Enviar redefinição de senha']);
    for (const nome of ['Caio', 'Duda', 'Ana']) {
      expect(screen.queryByRole('button', { name: `Ações de ${nome}` })).toBeNull();
    }
    expect(screen.queryByRole('link', { name: 'Adicionar convite' })).toBeNull();
  });

  test('T2-O8 CA-P03: SUPORTE vê "E-mail enviado", nunca o link', async () => {
    abrir('SUPORTE', '/mais/admin/usuarios', {
      'POST /api/v1/admin/usuarios/2/link-redefinicao': () =>
        respostaJson(201, { expiraEm: '2026-12-08T13:00:00Z', emailEnviado: true }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Ações de Bia' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enviar redefinição de senha' }));
    expect(await screen.findByText('E-mail enviado para bia@x.com. O link vale 1 hora.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copiar link' })).toBeNull();
  });

  test('T2-O8 CA-P03: se o e-mail não sair, SUPORTE é avisado', async () => {
    abrir('SUPORTE', '/mais/admin/usuarios', {
      'POST /api/v1/admin/usuarios/2/link-redefinicao': () =>
        respostaJson(201, { expiraEm: '2026-12-08T13:00:00Z', emailEnviado: false }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Ações de Bia' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enviar redefinição de senha' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível enviar o e-mail');
  });

  test('T2-O8 CA-P07: FINANCEIRO registra pagamento com os planos públicos, sem pedir rota de SISTEMA', async () => {
    const f = abrir('FINANCEIRO', '/mais/admin/usuarios', {
      'GET /api/v1/planos': () =>
        respostaJson(200, { vendaAtiva: true, diasTeste: null, planos: [PLANO], fornecedor: null }),
      'POST /api/v1/admin/usuarios/2/pagamentos': () => respostaJson(201, {}),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Ações de Bia' }));
    expect(acoes().map((b) => b.textContent)).toEqual(['Registrar pagamento']);
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pagamento' }));
    fireEvent.change(await screen.findByLabelText('Valor recebido (R$)'), { target: { value: '19,90' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pagamento' }));
    await waitFor(() => expect(urls(f)).toContain('/api/v1/admin/usuarios/2/pagamentos'));
    expect(urls(f)).not.toContain('/api/v1/admin/planos');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('T2-O8 CA-P07: em Cobrança, SUPORTE vê só a lista de cobranças', async () => {
    const f = abrir('SUPORTE', '/mais/admin/cobranca');
    expect(await screen.findByText('Nenhuma cobrança.')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Cupons de teste' })).toBeNull();
    for (const u of ['/admin/cobranca', '/admin/planos', '/admin/cupons']) {
      expect(urls(f)).not.toContain(`/api/v1${u}`);
    }
  });

  test('T2-O8 CA-P07: ADMIN escolhe entre os quatro papéis, com a explicação de cada um', async () => {
    const f = abrir('ADMIN', '/mais/admin/usuarios', {
      'PUT /api/v1/admin/usuarios/2/papel': () => respostaJson(200, USUARIOS.itens[0]),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Ações de Bia' }));
    fireEvent.click(screen.getByRole('button', { name: 'Alterar papel' }));
    const grupo = screen.getByRole('group', { name: 'Papel de Bia' });
    const opcoes = within(grupo).getAllByRole('radio') as HTMLInputElement[];
    expect(opcoes.map((o) => o.value)).toEqual(['USER', 'SUPORTE', 'FINANCEIRO', 'ADMIN']);
    expect(opcoes.find((o) => o.checked)?.value).toBe('USER');
    expect(document.activeElement).toBe(opcoes[0] as HTMLInputElement);
    fireEvent.click(within(grupo).getByRole('radio', { name: /^Suporte/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar papel' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Papel de Bia' })).toBeNull());
    const put = f.chamadas.find((c) => c.method === 'PUT');
    expect(JSON.parse((await put?.text()) ?? '{}')).toEqual({ papel: 'SUPORTE' });
  });

  test('T2-O8 CA-P05: 403 no meio do uso mostra "Acesso negado" com saída, sem "Tentar de novo"', async () => {
    abrir('SUPORTE', '/mais/admin/usuarios', {
      'GET /api/v1/admin/usuarios': () => respostaProblema(403, 'ACESSO_NEGADO', 'Acesso negado.'),
    });
    expect(await screen.findByText('Acesso negado')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voltar para o Mais' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
  });
});
