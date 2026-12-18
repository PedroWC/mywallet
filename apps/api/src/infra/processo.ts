export type DepsTratadoresDeProcesso = {
  processo: Pick<NodeJS.Process, 'on' | 'exit'>;
  logger: { fatal(o: object, m: string): void };
  encerrar(sinal: string, codigo: number): Promise<void>;
  /** Teto para o encerramento; passado ele, o processo sai à força. Padrão: 10 s. */
  prazoMs?: number;
};

/**
 * Exceção ou promessa rejeitada sem tratamento deixam o processo em estado indefinido: registra em
 * `fatal` e encerra com código 1, para o orquestrador reiniciar o contêiner. Se o encerramento
 * travar (conexões abertas), sai à força depois do prazo.
 */
export function instalarTratadoresDeProcesso(d: DepsTratadoresDeProcesso): void {
  const tratar = (sinal: string, mensagem: string) => (erro: unknown) => {
    d.logger.fatal({ err: erro }, mensagem);
    const forcar = setTimeout(() => d.processo.exit(1), d.prazoMs ?? 10_000);
    forcar.unref();
    void d.encerrar(sinal, 1);
  };
  d.processo.on('uncaughtException', tratar('uncaughtException', 'excecao nao capturada'));
  d.processo.on('unhandledRejection', tratar('unhandledRejection', 'promessa rejeitada sem tratamento'));
}
