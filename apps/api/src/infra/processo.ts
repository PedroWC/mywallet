export type DepsTratadoresDeProcesso = {
  processo: Pick<NodeJS.Process, 'on' | 'exit'>;
  logger: { fatal(o: object, m: string): void };
  encerrar(sinal: string, codigo: number): Promise<void>;
  /** Teto para o encerramento; passado ele, o processo sai à força. Padrão: 10 s. */
  prazoMs?: number;
};

/**
 * Do valor que derrubou o processo só vão ao log o tipo, o SQLSTATE e as linhas da pilha: a mensagem,
 * a causa e as propriedades de um erro arbitrário (ou o próprio valor rejeitado) podem carregar e-mail,
 * token ou valor financeiro (RNF-09, RNF-11).
 */
function resumoDoValor(valor: unknown): { type: string; code?: string; stack?: string } {
  if (!(valor instanceof Error)) return { type: typeof valor };
  const code = (valor as { code?: unknown }).code;
  const stack = valor.stack
    ?.split('\n')
    .filter((l) => /^\s+at /.test(l))
    .join('\n');
  return {
    type: valor.name,
    ...(typeof code === 'string' ? { code } : {}),
    ...(stack ? { stack } : {}),
  };
}

/**
 * Exceção ou promessa rejeitada sem tratamento deixam o processo em estado indefinido: registra em
 * `fatal` e encerra com código 1, para o orquestrador reiniciar o contêiner. Se o encerramento
 * travar (conexões abertas), sai à força depois do prazo.
 */
export function instalarTratadoresDeProcesso(d: DepsTratadoresDeProcesso): void {
  const tratar = (sinal: string, mensagem: string) => (erro: unknown) => {
    d.logger.fatal({ err: resumoDoValor(erro) }, mensagem);
    const forcar = setTimeout(() => d.processo.exit(1), d.prazoMs ?? 10_000);
    forcar.unref();
    void d.encerrar(sinal, 1);
  };
  d.processo.on('uncaughtException', tratar('uncaughtException', 'excecao nao capturada'));
  d.processo.on('unhandledRejection', tratar('unhandledRejection', 'promessa rejeitada sem tratamento'));
}
