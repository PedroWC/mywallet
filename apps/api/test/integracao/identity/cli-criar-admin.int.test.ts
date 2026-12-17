import { describe, expect, test } from 'bun:test';
import { executarCriarAdmin } from '../../../src/modules/identity/cli/criar-admin';
import { relogioDoSistema } from '../../../src/shared-kernel';
import { consultar, obterBancoDeTeste } from '../../support/postgres';
import { criarAppDeTeste } from '../../support/usuarios';

/** E-mails únicos por execução: a suíte roda de novo no mesmo banco (POSTGRES_TEST_URL). */
const SUFIXO = crypto.randomUUID().slice(0, 8);
const email = (nome: string) => `${nome}-${SUFIXO}@teste.dev`;

const USO = 'Uso: bun run admin:criar -- --email <e-mail> --nome <nome> [--forcar]';

async function semAdmin() {
  const { pool } = await obterBancoDeTeste();
  await consultar(pool, "UPDATE usuario SET papel = 'USER' WHERE papel = 'ADMIN'");
  const saida: string[] = [];
  const rodar = (args: string[], env: Record<string, string | undefined>, stdin = '') =>
    executarCriarAdmin(args, {
      env,
      lerStdin: async () => stdin,
      pool,
      relogio: relogioDoSistema(),
      saida: (l) => void saida.push(l),
    });
  return { pool, saida, rodar };
}

describe('CLI admin:criar', () => {
  test('cria o admin, audita, recusa o segundo e aceita --forcar; nunca imprime a senha', async () => {
    const { pool, saida, rodar } = await semAdmin();
    const env = { ADMIN_SENHA: 'senha-do-admin-1' };

    expect(await rodar(['--email', email('boot'), '--nome', 'Boot'], env)).toBe(0);
    expect(saida).toContain(`Administrador criado: ${email('boot')}`);
    const [u] = await consultar<{ ID: number; PAPEL: string; STATUS: string }>(
      pool,
      'SELECT id, papel, status FROM usuario WHERE email = :email',
      { email: email('boot') },
    );
    expect(u).toMatchObject({ PAPEL: 'ADMIN', STATUS: 'ATIVO' });
    const aud = await consultar(
      pool,
      "SELECT 1 FROM auditoria WHERE acao = 'ADMIN_BOOTSTRAP' AND alvo_id = :id",
      {
        id: u?.ID,
      },
    );
    expect(aud).toHaveLength(1);

    saida.length = 0;
    expect(await rodar(['--email', email('outro'), '--nome', 'Outro'], env)).toBe(1);
    expect(saida).toEqual(['Já existe um administrador. Use --forcar para criar outro.']);
    expect(await rodar(['--email', email('outro'), '--nome', 'Outro', '--forcar'], env)).toBe(0);
    expect(saida.join('\n')).not.toContain('senha-do-admin-1');
  });

  test('lê a senha do stdin; senha curta e falta de --email falham', async () => {
    const { saida, rodar } = await semAdmin();
    expect(await rodar(['--email', email('stdin'), '--nome', 'Stdin'], {}, 'senha-via-stdin-1\n')).toBe(0);

    const app = await criarAppDeTeste();
    const login = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Real-IP': '203.0.113.99' },
      body: JSON.stringify({ email: email('stdin'), senha: 'senha-via-stdin-1' }),
    });
    expect(login.status).toBe(200);

    saida.length = 0;
    expect(
      await rodar(['--email', email('curta'), '--nome', 'C', '--forcar'], { ADMIN_SENHA: 'curta' }),
    ).toBe(1);
    expect(saida).toEqual(['A senha precisa ter ao menos 10 caracteres.']);
    saida.length = 0;
    expect(await rodar(['--nome', 'Sem Email'], { ADMIN_SENHA: 'senha-do-admin-1' })).toBe(1);
    expect(saida).toEqual([USO]);
  });
});
