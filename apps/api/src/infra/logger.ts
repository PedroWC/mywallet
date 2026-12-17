import pino from 'pino';

/**
 * O erro do PostgreSQL leva valores da linha em `detail`, `where` e às vezes em `message`
 * (descrição e valor de fatura, e-mail...). Dele só vão ao log o código, os nomes e a pilha (RNF-09).
 */
function serializarErro(erro: unknown): unknown {
  if (!(erro instanceof Error)) return erro;
  const pg = erro as Error & {
    severity?: unknown;
    code?: string;
    constraint?: string;
    table?: string;
    column?: string;
  };
  if (typeof pg.severity !== 'string') return pino.stdSerializers.err(erro);
  return {
    type: 'DatabaseError',
    code: pg.code,
    constraint: pg.constraint,
    table: pg.table,
    column: pg.column,
    stack: erro.stack
      ?.split('\n')
      .filter((l) => /^\s+at /.test(l))
      .join('\n'),
  };
}

export function criarLogger(nivel: string, destino?: pino.DestinationStream): pino.Logger {
  return pino(
    {
      level: nivel,
      serializers: { err: serializarErro },
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'res.headers["set-cookie"]',
          '*.senha',
          '*.novaSenha',
          '*.senhaAtual',
          '*.token',
          '*.refreshToken',
          '*.password',
          'senha',
          'novaSenha',
          'senhaAtual',
          'token',
          'refreshToken',
          'password',
        ],
        censor: '[REDACTED]',
      },
    },
    destino,
  );
}
