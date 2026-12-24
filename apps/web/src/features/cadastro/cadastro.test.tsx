import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import type { EstadoCadastroDto } from '@extrato/shared';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import {
  criarFetchFalso,
  type RotasFalsas,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

const VERSOES = { termos: 'v1', privacidade: 'v1' };
const estado = (modo: EstadoCadastroDto['modo']) => () =>
  respostaJson(200, { modo, chaveCaptcha: 'chave-publica', versoes: VERSOES });

/** hCaptcha falso: entrega o token assim que é desenhado, como quem já resolveu o desafio. */
let desenhos: { callback(t: string): void; 'expired-callback'(): void }[] = [];
let reinicios = 0;
beforeEach(() => {
  desenhos = [];
  reinicios = 0;
  (window as { hcaptcha?: unknown }).hcaptcha = {
    render: (_el: HTMLElement, o: (typeof desenhos)[number]) => {
      desenhos.push(o);
      return 'w1';
    },
    reset: () => {
      reinicios += 1;
    },
    remove: () => {},
  };
});
afterEach(() => {
  (window as { hcaptcha?: unknown }).hcaptcha = undefined;
});
const resolverCaptcha = async () => {
  await waitFor(() => expect(desenhos.length).toBeGreaterThan(0));
  act(() => desenhos.at(-1)?.callback('tok'));
};

function abrir(rota: string, rotas: RotasFalsas, sessaoInicial: ReturnType<typeof sessaoDto> | null = null) {
  const f = criarFetchFalso(rotas);
  const r = renderizarComApp(undefined, { rota, fetch: f.fetch, sessaoInicial });
  return { ...f, ...r };
}
const enviadas = (f: { chamadas: Request[] }, caminho: string) =>
  f.chamadas.filter((c) => c.method === 'POST' && c.url.endsWith(caminho));

describe('T2-O6 CA-W01: pedido de cadastro', () => {
  test('T2-O6 CA-W01: aberto, envia e-mail, aceites e captcha, e avisa para olhar o e-mail', async () => {
    const f = abrir('/cadastro', {
      'GET /api/v1/cadastro/estado': estado('ABERTO'),
      'POST /api/v1/cadastro/solicitar': () => respostaJson(202, { mensagem: 'Confira seu e-mail.' }),
    });
    fireEvent.change(await screen.findByLabelText('E-mail'), { target: { value: 'nova@exemplo.com' } });
    fireEvent.click(screen.getByRole('checkbox'));
    await resolverCaptcha();
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect((await screen.findByRole('status')).textContent).toContain('Confira seu e-mail.');
    expect(await enviadas(f, '/cadastro/solicitar')[0]?.json()).toEqual({
      email: 'nova@exemplo.com',
      versaoTermos: 'v1',
      versaoPrivacidade: 'v1',
      tokenCaptcha: 'tok',
    });
  });

  test('T2-O6 CA-W01: sem e-mail, aceite ou captcha, mostra o erro de cada um, foca o primeiro e não envia', async () => {
    const f = abrir('/cadastro', { 'GET /api/v1/cadastro/estado': estado('ABERTO') });
    fireEvent.click(await screen.findByRole('button', { name: 'Criar conta' }));
    const caixa = screen.getByRole('checkbox');
    await waitFor(() => expect(caixa.getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById(caixa.getAttribute('aria-describedby') ?? '')?.textContent).toContain(
      'Aceite',
    );
    const email = screen.getByLabelText('E-mail');
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement === email).toBe(true);
    expect(screen.getByText('Confirme que você é uma pessoa.')).toBeTruthy();
    expect(enviadas(f, '/cadastro/solicitar')).toHaveLength(0);
  });

  test('T2-O6 CA-W01: erro da API aparece e o captcha recomeça (o token só vale uma vez)', async () => {
    abrir('/cadastro', {
      'GET /api/v1/cadastro/estado': estado('ABERTO'),
      'POST /api/v1/cadastro/solicitar': () =>
        respostaProblema(422, 'EMAIL_DESCARTAVEL', 'Use um e-mail permanente.'),
    });
    fireEvent.change(await screen.findByLabelText('E-mail'), { target: { value: 'a@mailinator.com' } });
    fireEvent.click(screen.getByRole('checkbox'));
    await resolverCaptcha();
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByText('Use um e-mail permanente.')).toBeTruthy();
    expect(reinicios).toBe(1);
  });

  test('T2-O6 CA-W01: na lista de espera pede só a privacidade', async () => {
    const f = abrir('/cadastro', {
      'GET /api/v1/cadastro/estado': estado('LISTA_DE_ESPERA'),
      'POST /api/v1/cadastro/lista-de-espera': () => respostaJson(202, { mensagem: 'Pronto.' }),
    });
    expect(await screen.findByRole('heading', { name: 'Lista de espera' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Termos de uso/ })).toBeNull();
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'nova@exemplo.com' } });
    fireEvent.click(screen.getByRole('checkbox'));
    await resolverCaptcha();
    fireEvent.click(screen.getByRole('button', { name: 'Entrar na lista' }));
    expect(await screen.findByText('Pronto.')).toBeTruthy();
    expect(await enviadas(f, '/cadastro/lista-de-espera')[0]?.json()).toEqual({
      email: 'nova@exemplo.com',
      versaoPrivacidade: 'v1',
      tokenCaptcha: 'tok',
    });
  });

  test('T2-O6 CA-W01: fechado diz que não há cadastro; carregando e falha têm estado próprio', async () => {
    let falhar = true;
    abrir('/cadastro', {
      'GET /api/v1/cadastro/estado': () =>
        falhar ? respostaProblema(500, 'ERRO_INTERNO', 'x') : estado('FECHADO')(),
    });
    expect(screen.getByRole('status')).toBeTruthy();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Tentar de novo' }).finally(() => (falhar = false)),
    );
    expect(await screen.findByText(/novos cadastros estão fechados/i)).toBeTruthy();
    expect(screen.queryByLabelText('E-mail')).toBeNull();
  });

  test('a tela de entrada oferece o cadastro só quando ele existe', async () => {
    const { unmount } = abrir('/entrar', { 'GET /api/v1/cadastro/estado': estado('ABERTO') });
    expect((await screen.findByRole('link', { name: 'Criar conta' })).getAttribute('href')).toBe('/cadastro');
    unmount();
    const f = abrir('/entrar', { 'GET /api/v1/cadastro/estado': estado('FECHADO') });
    await waitFor(() => expect(f.chamadas.some((c) => c.url.endsWith('/cadastro/estado'))).toBe(true));
    await screen.findByRole('link', { name: /Política de privacidade/ });
    expect(screen.queryByRole('link', { name: 'Criar conta' })).toBeNull();
  });
});

describe('T2-O6 CA-W01: confirmação do cadastro', () => {
  const TOKEN = 'x'.repeat(43);
  const ROTA = `/confirmar-cadastro/${TOKEN}`;
  const consulta = {
    [`GET /api/v1/cadastro/confirmar/${TOKEN}`]: () => respostaJson(200, { email: 'n@e.com' }),
  };
  const preencher = async () => {
    fireEvent.change(await screen.findByLabelText('Nome'), { target: { value: 'Bia' } });
    for (const campo of ['Senha', 'Confirme a senha']) {
      fireEvent.change(screen.getByLabelText(campo), { target: { value: 'uma-senha-bem-grande' } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
  };

  test('T2-O6 CA-W01: mostra o e-mail, cria a conta e entra', async () => {
    const f = abrir(ROTA, {
      ...consulta,
      'POST /api/v1/cadastro/confirmar': () => respostaJson(201, sessaoDto('USER')),
    });
    expect(await screen.findByText('n@e.com')).toBeTruthy();
    expect(screen.getByText(/Continue só se este e-mail for seu/)).toBeTruthy();
    await preencher();
    expect(await screen.findByRole('heading', { name: 'Mês' })).toBeTruthy();
    expect(await enviadas(f, '/cadastro/confirmar')[0]?.json()).toEqual({
      token: TOKEN,
      nome: 'Bia',
      senha: 'uma-senha-bem-grande',
    });
  });

  test('T2-O6 CA-W01: link inválido explica e leva a pedir outro', async () => {
    abrir(ROTA, {
      [`GET /api/v1/cadastro/confirmar/${TOKEN}`]: () => respostaProblema(422, 'TOKEN_INVALIDO', 'x'),
    });
    expect(await screen.findByText('Este link é inválido, expirou ou já foi usado.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Pedir outro link' }).getAttribute('href')).toBe('/cadastro');
  });

  test('T2-O6 CA-W01: cadastro fechado no meio do caminho mostra a mensagem e mantém o formulário', async () => {
    abrir(ROTA, {
      ...consulta,
      'POST /api/v1/cadastro/confirmar': () =>
        respostaProblema(403, 'CADASTRO_FECHADO', 'O cadastro está fechado no momento.'),
    });
    await preencher();
    expect(await screen.findByText('O cadastro está fechado no momento.')).toBeTruthy();
    expect(screen.getByLabelText('Nome')).toBeTruthy();
  });
});

describe('T2-O6 CA-T02: reaceite dos termos na interface', () => {
  const pendente = () => {
    const s = sessaoDto('USER');
    return { ...s, usuario: { ...s.usuario, aceiteNecessario: true } };
  };

  test('T2-O6 CA-T02: bloqueia o app até aceitar as versões vigentes', async () => {
    const f = abrir(
      '/mes',
      {
        'GET /api/v1/cadastro/estado': estado('FECHADO'),
        'POST /api/v1/eu/termos/aceitar': () => respostaJson(204),
        'POST /api/v1/auth/refresh': () => respostaJson(200, sessaoDto('USER', 't2')),
      },
      pendente(),
    );
    expect(await screen.findByRole('heading', { name: 'Termos atualizados' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Mês' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Aceitar e continuar' }));
    expect(await screen.findByRole('heading', { name: 'Mês' })).toBeTruthy();
    expect(await enviadas(f, '/eu/termos/aceitar')[0]?.json()).toEqual({
      versaoTermos: 'v1',
      versaoPrivacidade: 'v1',
    });
  });

  test('T2-O6 CA-T02: quem não aceita ainda exporta ou exclui os dados', async () => {
    abrir('/mais/configuracoes/meus-dados', { 'GET /api/v1/cadastro/estado': estado('FECHADO') }, pendente());
    expect(await screen.findByRole('heading', { level: 1, name: 'Meus dados' })).toBeTruthy();
  });

  test('T2-O6 CA-T02: falha ao aceitar mostra o erro e deixa tentar de novo', async () => {
    abrir(
      '/mes',
      {
        'GET /api/v1/cadastro/estado': estado('FECHADO'),
        'POST /api/v1/eu/termos/aceitar': () => respostaProblema(422, 'ACEITE_OBRIGATORIO', 'Versão antiga.'),
      },
      pendente(),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Aceitar e continuar' }));
    expect(await screen.findByText('Versão antiga.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Aceitar e continuar' })).toBeTruthy();
  });
});

describe('T2-O6: textos legais', () => {
  test('mostra títulos, listas e negrito do texto vigente, sem interpretar HTML', async () => {
    abrir('/termos', {
      'GET /api/v1/termos': () =>
        respostaJson(200, {
          versao: 'v1',
          texto: '# Termos de uso\n\nVersão: v1\n\n## 1. Início\n\n- **Conta:** a <b>sua</b>\n- Outra',
        }),
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Termos de uso' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: '1. Início' })).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('Conta:').tagName).toBe('STRONG');
    expect(screen.getByText(/<b>sua<\/b>/)).toBeTruthy();
  });

  test('sem texto publicado, diz isso', async () => {
    abrir('/privacidade', {
      'GET /api/v1/privacidade': () => respostaProblema(404, 'RECURSO_NAO_ENCONTRADO', 'x'),
    });
    expect(await screen.findByText('Este texto ainda não foi publicado.')).toBeTruthy();
  });
});
