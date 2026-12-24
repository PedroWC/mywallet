import { describe, expect, test } from 'bun:test';
import type { MailSender, MensagemDeEmail } from '../../../src/application/mail';
import { portasDosLembretes } from '../../../src/composicao';
import { carregarAmbiente } from '../../../src/config/ambiente';
import { criarLogger } from '../../../src/infra/logger';
import { criarMailSender } from '../../../src/infra/mail/criar-mail-sender';
import { MailSenderComRegistro } from '../../../src/infra/mail/mail-com-registro';
import { MailSenderNulo } from '../../../src/infra/mail/mail-nulo';
import { RegistroDeEnviosPostgres } from '../../../src/infra/mail/registro-de-envios-postgres';
import type { Conexao } from '../../../src/infra/postgres/conexao';
import { criarModuloLembretes } from '../../../src/modules/lembretes/composicao';
import type { PortasDeLembrete } from '../../../src/modules/lembretes/domain/portas';
import { MailFalso } from '../../support/identity';
import { contaComLembretes } from '../../support/lembretes';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';
import { relogioAjustavel } from '../../support/relogio';
import { iniciarSmtpFalso } from '../../support/smtp-falso';

/** 07/01/2027, 8h em Campo Grande (UTC-4). */
const DIA_7_8H = '2027-01-07T12:00:00Z';
const USO_RECENTE = '2026-12-20';

async function montar(o: { mail?: MailSender; inicio?: string; portas?: PortasDeLembrete<Conexao> } = {}) {
  const { pool } = await obterBancoDeTeste();
  // A rotina percorre o banco inteiro, que é compartilhado: só as contas deste teste ficam ligadas.
  await executar(pool, 'UPDATE parametro_usuario SET lembrar_faturas = false, lembrar_fixos = false');
  const relogio = relogioAjustavel(o.inicio ?? DIA_7_8H);
  const falso = new MailFalso();
  const log: string[] = [];
  const instancia = () =>
    criarModuloLembretes({
      pool,
      relogio,
      mail: o.mail ?? falso,
      portas: o.portas ?? portasDosLembretes(),
      logger: criarLogger('debug', { write: (l: string) => void log.push(l) }),
      appUrl: 'https://extrato.teste.dev',
    });
  const modulo = instancia();
  const rodarEm = async (iso: string) => {
    relogio.definir(iso);
    await modulo.rodar();
  };
  const registrados = async (u: { id: number }) => {
    const [l] = await consultar<{ N: number }>(
      pool,
      'SELECT count(*)::int AS n FROM lembrete_enviado WHERE usuario_id = :u',
      { u: u.id },
    );
    return l?.N;
  };
  return { pool, relogio, enviados: falso.enviados, log, modulo, instancia, rodarEm, registrados };
}

const linhas = (texto: string | undefined) => (texto ?? '').split('\n').filter((l) => l.startsWith('- '));

describe('rotina dos lembretes de vencimento (RN-LEM)', () => {
  test('LEM CA-01: com tudo desligado nada é enviado nem registrado', async () => {
    const m = await montar();
    const c = await contaComLembretes(m.pool, { faturas: false, fixos: false });
    await c.cartao('C6', 10, USO_RECENTE);
    await c.fixo('Aluguel', 10);
    await m.modulo.rodar();
    expect(m.enviados).toEqual([]);
    expect(await m.registrados(c)).toBe(0);
  });

  test('RN-LEM-01: os dois lembretes são independentes', async () => {
    const m = await montar();
    for (const o of [{ faturas: false }, { fixos: false }]) {
      const c = await contaComLembretes(m.pool, o);
      await c.cartao('C6', 10, USO_RECENTE);
      await c.fixo('Aluguel', 10);
    }
    await m.modulo.rodar();
    expect(m.enviados.map((e) => linhas(e.texto))).toEqual([
      ['- Aluguel: 10/01/2027'],
      ['- Fatura C6: 10/01/2027'],
    ]);
  });

  test('LEM CA-02: sai no dia 7 às 8h, com nome e data, e nunca de novo', async () => {
    const m = await montar();
    const c = await contaComLembretes(m.pool);
    await c.cartao('C6', 10, USO_RECENTE);
    await m.rodarEm('2027-01-06T20:00:00Z');
    await m.rodarEm('2027-01-07T11:59:00Z');
    expect(m.enviados).toEqual([]);
    for (const quando of [DIA_7_8H, '2027-01-07T13:00:00Z', '2027-01-08T12:00:00Z', '2027-01-09T12:00:00Z']) {
      await m.rodarEm(quando);
    }
    await m.rodarEm('2027-01-10T12:00:00Z');
    expect(m.enviados).toHaveLength(1);
    expect(m.enviados[0]).toMatchObject({
      para: c.email,
      assunto: 'Vencimentos dos próximos dias',
      tipo: 'AVISO',
      usuarioId: c.id,
    });
    expect(linhas(m.enviados[0]?.texto)).toEqual(['- Fatura C6: 10/01/2027']);
    expect(m.enviados[0]?.texto).toContain('https://extrato.teste.dev/mais/configuracoes');
  });

  test('RN-LEM-05: 8h é a hora da pessoa', async () => {
    const m = await montar();
    const c = await contaComLembretes(m.pool, { fuso: 'America/Noronha' });
    await c.cartao('C6', 10, USO_RECENTE);
    await m.rodarEm('2027-01-07T09:59:00Z');
    expect(m.enviados).toHaveLength(0);
    await m.rodarEm('2027-01-07T10:00:00Z');
    expect(m.enviados).toHaveLength(1);
  });

  test('LEM CA-03: em 29/12 avisa o que vence no dia 1º do ano seguinte', async () => {
    const m = await montar({ inicio: '2026-12-29T12:00:00Z' });
    const c = await contaComLembretes(m.pool);
    await c.cartao('C6', 1, USO_RECENTE);
    await c.fixo('Aluguel', 1);
    await c.fixo('Condomínio', 31);
    await m.modulo.rodar();
    expect(linhas(m.enviados[0]?.texto)).toEqual([
      '- Condomínio: 31/12/2026',
      '- Aluguel: 01/01/2027',
      '- Fatura C6: 01/01/2027',
    ]);
  });

  test('LEM CA-04: com a data do PDF depois, mostra a do PDF e não há segundo aviso', async () => {
    const m = await montar();
    const c = await contaComLembretes(m.pool);
    const cartao = await c.cartao('C6', 10, USO_RECENTE);
    await c.fatura(cartao, '2027-01-12');
    await m.rodarEm(DIA_7_8H);
    expect(m.enviados).toEqual([]);
    for (const dia of ['09', '10', '11', '12']) await m.rodarEm(`2027-01-${dia}T12:00:00Z`);
    expect(m.enviados.map((e) => linhas(e.texto))).toEqual([['- Fatura C6: 12/01/2027']]);
  });

  test('LEM CA-04: fatura importada depois do aviso não gera outro', async () => {
    const m = await montar();
    const c = await contaComLembretes(m.pool);
    const cartao = await c.cartao('C6', 10, USO_RECENTE);
    await m.rodarEm(DIA_7_8H);
    await c.fatura(cartao, '2027-01-12');
    for (const dia of ['09', '10', '11', '12']) await m.rodarEm(`2027-01-${dia}T12:00:00Z`);
    expect(m.enviados).toHaveLength(1);
  });

  test('LEM CA-04: com a data do PDF antes, avisa até o dia 7 e nunca depois', async () => {
    const m = await montar();
    const c = await contaComLembretes(m.pool);
    await c.fatura(await c.cartao('C6', 10, USO_RECENTE), '2027-01-07');
    await m.rodarEm('2027-01-04T12:00:00Z');
    expect(m.enviados.map((e) => linhas(e.texto))).toEqual([['- Fatura C6: 07/01/2027']]);

    const atrasada = await contaComLembretes(m.pool);
    await atrasada.fatura(await atrasada.cartao('C6', 10, USO_RECENTE), '2027-01-07');
    for (const dia of ['08', '09', '10']) await m.rodarEm(`2027-01-${dia}T12:00:00Z`);
    expect(m.enviados).toHaveLength(1);
    expect(await m.registrados(atrasada)).toBe(0);
  });

  test('LEM CA-05 e CA-06: cartão parado ou inativo e fixo no crédito, pausado, encerrado ou receita não geram aviso', async () => {
    const m = await montar();
    const c = await contaComLembretes(m.pool);
    await c.cartao('No limite', 10, '2026-11-08');
    await c.cartao('Parado', 10, '2026-11-07');
    await c.cartao('Inativo', 10, USO_RECENTE, false);
    const credito = await c.cartao('Nunca usado', 10, null);
    await c.fixo('Aluguel', 10);
    await c.fixo('Streaming', 10, { meioId: credito });
    await c.fixo('Pausado', 10, { ativa: false });
    await c.fixo('Encerrado', 10, { fim: '2026-12-01' });
    await c.fixo('Último mês', 10, { fim: '2027-01-01' });
    await c.fixo('Futuro', 10, { inicio: '2027-02-01' });
    await c.fixo('Salário', 10, { tipo: 'RECEITA' });
    await m.modulo.rodar();
    expect(m.enviados.map((e) => linhas(e.texto))).toEqual([
      ['- Aluguel: 10/01/2027', '- Fatura No limite: 10/01/2027', '- Último mês: 10/01/2027'],
    ]);
  });

  test('LEM CA-07: fatura e dois fixos na mesma janela saem num e-mail só', async () => {
    const m = await montar();
    const c = await contaComLembretes(m.pool);
    await c.cartao('C6', 10, USO_RECENTE);
    await c.fixo('Aluguel', 8);
    await c.fixo('Internet', 9);
    await m.modulo.rodar();
    expect(m.enviados.map((e) => linhas(e.texto))).toEqual([
      ['- Aluguel: 08/01/2027', '- Internet: 09/01/2027', '- Fatura C6: 10/01/2027'],
    ]);
    expect(await m.registrados(c)).toBe(3);
  });

  test('LEM CA-08: duas instâncias juntas mandam um e-mail por conta', async () => {
    const m = await montar();
    for (let i = 0; i < 4; i++) {
      const c = await contaComLembretes(m.pool);
      await c.cartao('C6', 10, USO_RECENTE);
      await c.fixo('Aluguel', 10);
    }
    await Promise.all([m.instancia().rodar(), m.instancia().rodar()]);
    expect(m.enviados.flatMap((e) => linhas(e.texto))).toHaveLength(8);
    expect(new Set(m.enviados.map((e) => e.para)).size).toBe(4);
    expect(m.enviados).toHaveLength(4);
  });

  test('LEM CA-09: depois de 2 dias parada, avisa o que ainda não venceu; o vencido, não', async () => {
    const m = await montar();
    const c = await contaComLembretes(m.pool);
    await c.fixo('Aluguel', 10);
    await c.fixo('Vencida', 8);
    await m.rodarEm('2027-01-09T15:00:00Z');
    expect(m.enviados.map((e) => linhas(e.texto))).toEqual([['- Aluguel: 10/01/2027']]);
  });

  test('RN-LEM-05: quem liga no dia do vencimento recebe uma vez, hoje', async () => {
    const m = await montar();
    const c = await contaComLembretes(m.pool);
    await c.fixo('Aluguel', 10);
    await m.rodarEm('2027-01-10T18:00:00Z');
    await m.rodarEm('2027-01-10T19:00:00Z');
    expect(m.enviados).toHaveLength(1);
  });

  test('LEM CA-10: conta bloqueada ou com assinatura cancelada não recebe nada', async () => {
    const m = await montar();
    const bloqueada = await contaComLembretes(m.pool, { status: 'BLOQUEADO' });
    const cancelada = await contaComLembretes(m.pool);
    await executar(
      m.pool,
      `INSERT INTO assinatura (usuario_id, plano_id, status) SELECT :u, id, 'CANCELADA' FROM plano WHERE padrao
       ON CONFLICT (usuario_id) DO UPDATE SET status = 'CANCELADA'`,
      { u: cancelada.id },
    );
    for (const c of [bloqueada, cancelada]) await c.fixo('Aluguel', 10);
    await m.modulo.rodar();
    expect(m.enviados).toEqual([]);
    expect([await m.registrados(bloqueada), await m.registrados(cancelada)]).toEqual([0, 0]);
  });

  test('LEM CA-11: sem valor nem estabelecimento na mensagem, no log e em envio_email; log e registro sem nome nem endereço', async () => {
    const smtp = iniciarSmtpFalso();
    try {
      const { pool } = await obterBancoDeTeste();
      const ambiente = carregarAmbiente({
        DATABASE_URL: 'postgres://u:s@localhost/nao-usado',
        JWT_SECRET: 'x'.repeat(32),
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: String(smtp.porta),
        SMTP_FROM: 'extrato@teste.dev',
      });
      const mail = new MailSenderComRegistro(criarMailSender(ambiente), new RegistroDeEnviosPostgres(pool));
      const m = await montar({ mail });
      const c = await contaComLembretes(pool);
      await c.cartao('Cartão\r\nBcc: intruso@x.com', 10, USO_RECENTE);
      await c.fixo('Aluguel Secreto', 10);
      await m.modulo.rodar();

      expect(smtp.mensagens).toHaveLength(1);
      const { para, texto } = smtp.mensagens[0] as { para: string; texto: string };
      expect(para).toBe(c.email);
      expect(texto).toContain('- Aluguel Secreto: 10/01/2027');
      expect(texto).toContain('- Fatura Cartão Bcc: intruso@x.com: 10/01/2027');
      expect(texto).not.toMatch(/^Bcc:/m);
      for (const proibido of ['987', 'R$', 'Sigilos']) expect(texto).not.toContain(proibido);

      const envios = await consultar(pool, 'SELECT * FROM envio_email WHERE usuario_id = :u', { u: c.id });
      expect(envios).toHaveLength(1);
      expect(envios[0]).toMatchObject({ TIPO: 'AVISO', STATUS: 'ENVIADO', ERRO: null });
      const registros = JSON.stringify(envios) + m.log.join('');
      expect(m.log.join('')).toContain(`"usuario_id":${c.id},"quantidade":2`);
      for (const proibido of [c.email, 'Aluguel', 'Cartão', 'intruso', '987.65', '98765', 'Sigilos']) {
        expect(registros).not.toContain(proibido);
      }
    } finally {
      smtp.parar();
    }
  });

  test('LEM CA-12: cada pessoa recebe só o que é seu', async () => {
    const m = await montar();
    const a = await contaComLembretes(m.pool);
    const b = await contaComLembretes(m.pool);
    await a.cartao('Cartão da A', 10, USO_RECENTE);
    await a.fixo('Fixo da A', 10);
    await b.cartao('Cartão da B', 10, USO_RECENTE);
    await b.fixo('Fixo da B', 10);
    await m.modulo.rodar();
    expect(Object.fromEntries(m.enviados.map((e) => [e.para, linhas(e.texto)]))).toEqual({
      [a.email]: ['- Fatura Cartão da A: 10/01/2027', '- Fixo da A: 10/01/2027'],
      [b.email]: ['- Fatura Cartão da B: 10/01/2027', '- Fixo da B: 10/01/2027'],
    });
  });

  test('LEM CA-13: sem SMTP nada é registrado como enviado', async () => {
    const m = await montar({ mail: new MailSenderNulo() });
    const c = await contaComLembretes(m.pool);
    await c.fixo('Aluguel', 10);
    await m.modulo.rodar();
    expect(await m.registrados(c)).toBe(0);
  });

  test('LEM CA-15: erro numa conta não impede as outras e vai ao log só com o id e o tipo do erro', async () => {
    const reais = portasDosLembretes();
    let ruim = 0;
    const m = await montar({
      portas: {
        ...reais,
        async fixos(cx, usuarioId) {
          if (usuarioId === ruim) throw new RangeError('Aluguel Secreto');
          return reais.fixos(cx, usuarioId);
        },
      },
    });
    const a = await contaComLembretes(m.pool);
    const b = await contaComLembretes(m.pool);
    ruim = a.id;
    for (const c of [a, b]) await c.fixo('Aluguel', 10);
    await m.modulo.rodar();
    expect(m.enviados.map((e) => e.para)).toEqual([b.email]);
    expect(await m.registrados(a)).toBe(0);
    expect(m.log.join('')).toContain(`"usuario_id":${a.id},"erro":"RangeError"`);
    expect(m.log.join('')).not.toContain('Secreto');
  });

  test('RN-LEM-04 e CA-15: servidor de e-mail que recusa não repete o aviso nem segura as outras contas', async () => {
    let recusar = '';
    const tentativas: MensagemDeEmail[] = [];
    const m = await montar({
      mail: {
        disponivel: true,
        async enviar(msg) {
          tentativas.push(msg);
          if (msg.para === recusar) throw new Error(`550 ${msg.para}`);
        },
      },
    });
    const a = await contaComLembretes(m.pool);
    const b = await contaComLembretes(m.pool);
    recusar = a.email;
    for (const c of [a, b]) await c.fixo('Aluguel', 10);
    await m.modulo.rodar();
    await m.modulo.rodar();
    expect(tentativas.map((t) => t.para)).toEqual([a.email, b.email]);
    expect(m.log.join('')).not.toContain(a.email);
  });
});
