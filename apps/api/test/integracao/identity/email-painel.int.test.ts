import { describe, expect, test } from 'bun:test';
import { obterBancoDeTeste } from '../../support/postgres';
import { relogioAjustavel } from '../../support/relogio';
import { criarAppDeTeste, criarUsuarioDeTeste, emitirAccessToken } from '../../support/usuarios';

type Painel = {
  email: { configurado: boolean; falhas24h: number };
  atencao: { codigo: string; quantidade: number }[];
};

async function painel(ultimaCopiaExterna: () => Promise<Date | null> = async () => null) {
  const { pool } = await obterBancoDeTeste();
  const relogio = relogioAjustavel('2026-12-07T12:00:00Z');
  const app = await criarAppDeTeste({ relogio, ultimaCopiaExterna });
  const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
  const token = await emitirAccessToken(admin, relogio);
  const ler = async () =>
    (await (
      await app.request('/api/v1/admin/painel', {
        headers: { Authorization: `Bearer ${token}`, 'X-Real-IP': '198.51.100.66' },
      })
    ).json()) as Painel;
  return { pool, ler };
}

describe('T2-O4 e-mail: registro de envios e alerta no painel (RN-EML-01)', () => {
  test('T2-O4 CA-M05: falhas de envio das últimas 24 h aparecem no painel como EMAIL_FALHAS_24H; as antigas e as bem-sucedidas não', async () => {
    const { pool, ler } = await painel();
    await pool.query('DELETE FROM envio_email');
    const antes = (await ler()).email.falhas24h;
    expect(antes).toBe(0);
    await pool.query(
      `INSERT INTO envio_email (tipo, status, tentativas, erro, criado_em) VALUES
         ('CONVITE', 'FALHOU', 3, 'SMTP_INDISPONIVEL', '2026-12-07T10:00:00Z'),
         ('REDEFINICAO', 'FALHOU', 3, 'SMTP_INDISPONIVEL', '2026-12-04T10:00:00Z'),
         ('CONVITE', 'ENVIADO', 1, NULL, '2026-12-07T10:00:00Z')`,
    );
    const p = await ler();
    expect(p.email.falhas24h).toBe(1);
    expect(p.atencao.find((a) => a.codigo === 'EMAIL_FALHAS_24H')?.quantidade).toBe(1);
    await pool.query('DELETE FROM envio_email');
  });

  test('T2-O4 CA-M06: o painel diz se o e-mail está configurado (o app de teste usa um remetente disponível)', async () => {
    const { ler } = await painel();
    const p = await ler();
    expect(typeof p.email.configurado).toBe('boolean');
  });
});

describe('E4: alerta de cópia externa do backup', () => {
  test('T2-O6 CA-B02: atrasada (mais de 36 h) ou desligada aparece no painel; em dia, não', async () => {
    const alerta = async (copia: string | null) => {
      const { ler } = await painel(async () => (copia ? new Date(copia) : null));
      return (await ler()).atencao.some((a) => a.codigo === 'BACKUP_EXTERNO_ATRASADO');
    };
    expect(await alerta(null)).toBe(true);
    expect(await alerta('2026-12-05T23:59:00Z')).toBe(true);
    expect(await alerta('2026-12-06T03:00:00Z')).toBe(false);
  });
});
