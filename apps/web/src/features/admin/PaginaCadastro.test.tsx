import { describe, expect, test } from 'bun:test';
import type { ConfiguracaoCadastroDto } from '@extrato/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import {
  criarFetchFalso,
  type RotasFalsas,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

const CONFIG: ConfiguracaoCadastroDto = {
  modo: 'FECHADO',
  modoEfetivo: 'FECHADO',
  limiteUsuarios: null,
  contas: 3,
  aguardando: 2,
  faltas: { listaDeEspera: [], aberto: ['SMTP', 'PLANO_PADRAO'] },
  atualizadoEm: '2026-12-01T00:00:00Z',
};
const LISTA = {
  itens: [
    { id: '1', email: 'a@x.com', criadoEm: '2026-12-01T12:00:00Z' },
    { id: '2', email: 'b@x.com', criadoEm: '2026-12-02T12:00:00Z' },
  ],
};

function abrir(rotas: RotasFalsas = {}) {
  const f = criarFetchFalso({
    'GET /api/v1/admin/cadastro': () => respostaJson(200, CONFIG),
    'GET /api/v1/admin/lista-de-espera': () => respostaJson(200, LISTA),
    ...rotas,
  });
  renderizarComApp(undefined, {
    rota: '/mais/admin/cadastro',
    fetch: f.fetch,
    sessaoInicial: sessaoDto('ADMIN'),
  });
  return f;
}
const envio = (f: { chamadas: Request[] }, metodo: string) => f.chamadas.find((c) => c.method === metodo);

describe('T2-O6: Admin → Cadastro', () => {
  test('T2-O6 CA-C03: mostra o que falta para abrir e o motivo da recusa', async () => {
    abrir({
      'PUT /api/v1/admin/cadastro': () =>
        respostaProblema(422, 'ABERTURA_BLOQUEADA', 'Faltam condições para abrir.', { faltas: ['SMTP'] }),
    });
    fireEvent.click(await screen.findByRole('radio', { name: 'Aberto' }));
    expect(screen.getByText('Envio de e-mail (SMTP)')).toBeTruthy();
    expect(screen.getByText('Plano padrão com limites')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Faltam condições para abrir.')).toBeTruthy();
  });

  test('T2-O6 CA-C02: salva modo e teto; teto vazio é sem teto', async () => {
    const f = abrir({ 'PUT /api/v1/admin/cadastro': () => respostaJson(200, CONFIG) });
    fireEvent.click(await screen.findByRole('radio', { name: 'Lista de espera' }));
    fireEvent.change(screen.getByLabelText('Teto de contas'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Cadastro atualizado.')).toBeTruthy();
    expect(await envio(f, 'PUT')?.json()).toEqual({ modo: 'LISTA_DE_ESPERA', limiteUsuarios: 50 });
  });

  test('T2-O6 CA-C02: teto inválido aparece ligado ao campo e não envia', async () => {
    const f = abrir();
    const campo = await screen.findByLabelText('Teto de contas');
    fireEvent.change(campo, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(campo.getAttribute('aria-invalid')).toBe('true'));
    expect(envio(f, 'PUT')).toBeUndefined();
  });

  test('T2-O6 CA-L01: avisa quando o que vale agora é diferente do configurado', async () => {
    abrir({
      'GET /api/v1/admin/cadastro': () =>
        respostaJson(200, { ...CONFIG, modo: 'ABERTO', modoEfetivo: 'LISTA_DE_ESPERA', limiteUsuarios: 3 }),
    });
    expect(await screen.findByText(/Agora vale: Lista de espera/)).toBeTruthy();
  });

  test('T2-O6 CA-L02: libera os escolhidos e mostra os links', async () => {
    const f = abrir({
      'POST /api/v1/admin/lista-de-espera/liberar': () =>
        respostaJson(201, {
          convites: [{ email: 'b@x.com', link: 'http://x/convite/abc', expiraEm: '2026-12-09T00:00:00Z' }],
          semConvite: 0,
        }),
    });
    const liberar = await screen.findByRole('button', { name: 'Liberar escolhidos' });
    expect((liberar as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: /b@x.com/ }));
    fireEvent.click(liberar);
    expect(await screen.findByText('http://x/convite/abc')).toBeTruthy();
    expect(await envio(f, 'POST')?.json()).toEqual({ ids: ['2'] });
  });

  test('T2-O6 CA-L02: liberar o último da lista não esconde os links dos convites', async () => {
    let itens = LISTA.itens.slice(0, 1);
    abrir({
      'GET /api/v1/admin/lista-de-espera': () => respostaJson(200, { itens }),
      'POST /api/v1/admin/lista-de-espera/liberar': () => {
        itens = [];
        return respostaJson(201, {
          convites: [{ email: 'a@x.com', link: 'http://x/convite/abc', expiraEm: '2026-12-09T00:00:00Z' }],
          semConvite: 0,
        });
      },
    });
    fireEvent.click(await screen.findByRole('checkbox', { name: /a@x.com/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Liberar escolhidos' }));
    expect(await screen.findByText('Ninguém na lista de espera.')).toBeTruthy();
    expect(screen.getByText('http://x/convite/abc')).toBeTruthy();
  });

  test('lista vazia e falha têm estado próprio', async () => {
    abrir({
      'GET /api/v1/admin/lista-de-espera': () => respostaJson(200, { itens: [] }),
      'GET /api/v1/admin/cadastro': () => respostaProblema(500, 'ERRO_INTERNO', 'x'),
    });
    expect(await screen.findByText('Ninguém na lista de espera.')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
  });
});
