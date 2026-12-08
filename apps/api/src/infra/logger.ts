import pino from 'pino';

export function criarLogger(nivel: string, destino?: pino.DestinationStream): pino.Logger {
  return pino(
    {
      level: nivel,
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
