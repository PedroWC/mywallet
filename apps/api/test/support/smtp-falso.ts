/** SMTP mínimo para o e2e: aceita qualquer mensagem e guarda o texto. Nunca usar fora de teste. */
export type MensagemRecebida = { para: string; texto: string };

/** Desfaz o quoted-printable, para o link do e-mail não chegar quebrado no meio. */
function decodificar(corpo: string): string {
  const semQuebras = corpo.replace(/=\r?\n/g, '');
  const bytes = semQuebras.replace(/=([0-9A-F]{2})/g, (_, h: string) =>
    String.fromCharCode(Number.parseInt(h, 16)),
  );
  return /=[0-9A-F]{2}/.test(semQuebras) ? Buffer.from(bytes, 'latin1').toString('utf8') : semQuebras;
}

type Conexao = { pendente: string; lendoDados: boolean; para: string };

export function iniciarSmtpFalso(): { porta: number; mensagens: MensagemRecebida[]; parar(): void } {
  const mensagens: MensagemRecebida[] = [];
  const servidor = Bun.listen<Conexao>({
    hostname: '127.0.0.1',
    port: 0,
    socket: {
      open(s) {
        s.data = { pendente: '', lendoDados: false, para: '' };
        s.write('220 smtp-falso\r\n');
      },
      data(s, pedaco) {
        const c = s.data;
        c.pendente += pedaco.toString('utf8');
        for (;;) {
          const fim = c.pendente.indexOf(c.lendoDados ? '\r\n.\r\n' : '\r\n');
          if (fim < 0) return;
          const trecho = c.pendente.slice(0, fim);
          c.pendente = c.pendente.slice(fim + (c.lendoDados ? 5 : 2));
          if (c.lendoDados) {
            c.lendoDados = false;
            mensagens.push({ para: c.para, texto: decodificar(trecho) });
            s.write('250 ok\r\n');
            continue;
          }
          const comando = trecho.slice(0, 4).toUpperCase();
          if (comando === 'RCPT') c.para = /<([^>]+)>/.exec(trecho)?.[1] ?? '';
          if (comando === 'DATA') c.lendoDados = true;
          s.write(
            comando === 'DATA'
              ? '354 fim com ponto\r\n'
              : comando === 'QUIT'
                ? '221 tchau\r\n'
                : '250 ok\r\n',
          );
        }
      },
    },
  });
  return { porta: servidor.port, mensagens, parar: () => servidor.stop(true) };
}
