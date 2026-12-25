import { readFile } from 'node:fs/promises';
import { constants, setPriority } from 'node:os';
import { montarEntrada } from './filho';

export interface LimitesDoIsolado {
  /** Tempo total, contando a subida do processo (padrão 10 s). */
  prazoMs?: number;
  /** Memória residente; medida só no Linux, onde a API roda em produção (padrão 512 MB). */
  memoriaMaximaMb?: number;
  /** Tamanho da resposta em bytes (padrão 16 MB). */
  saidaMaxima?: number;
}

export type MotivoDoEncerramento = 'PRAZO' | 'MEMORIA' | 'SAIDA';
export type DesfechoIsolado = { ok: true; saida: unknown } | { ok: false; motivo: MotivoDoEncerramento };

const INTERVALO_DA_MEMORIA_MS = 50;

async function memoriaResidenteMb(pid: number): Promise<number> {
  const status = await readFile(`/proc/${pid}/status`, 'utf8').catch(() => '');
  return Number(/^VmRSS:\s+(\d+) kB/m.exec(status)?.[1] ?? 0) / 1024;
}

/**
 * RNF-08: roda `programa` num processo à parte, para um arquivo hostil não parar a API. Só um processo pode ser
 * encerrado no meio de um laço síncrono e devolver a memória na hora. O conteúdo vai pela entrada padrão, nunca por
 * argumento, ambiente ou log (RNF-09), e o processo não recebe os segredos da API. Falha inesperada lança.
 */
export async function rodarIsolado(
  programa: string,
  entrada: { dados?: unknown; bytes: Uint8Array },
  limites: LimitesDoIsolado = {},
): Promise<DesfechoIsolado> {
  const { prazoMs = 10_000, memoriaMaximaMb = 512, saidaMaxima = 16 * 1024 * 1024 } = limites;
  let motivo: MotivoDoEncerramento | null = null;
  const filho = Bun.spawn([process.execPath, '--no-env-file', programa], {
    stdin: montarEntrada(entrada.dados, entrada.bytes),
    stdout: 'pipe',
    stderr: 'ignore',
    env: { PATH: process.env.PATH ?? '', NODE_ENV: process.env.NODE_ENV ?? '' },
  });
  const encerrar = (m: MotivoDoEncerramento) => {
    motivo ??= m;
    filho.kill('SIGKILL');
  };
  try {
    // Prioridade baixa: com a CPU disputada, a API passa na frente.
    setPriority(filho.pid, constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    // O processo já terminou, ou o sistema não deixa: a leitura segue na prioridade normal.
  }
  const prazo = setTimeout(() => encerrar('PRAZO'), prazoMs);
  const vigia =
    process.platform === 'linux'
      ? setInterval(() => {
          void memoriaResidenteMb(filho.pid).then((mb) => {
            if (mb > memoriaMaximaMb) encerrar('MEMORIA');
          });
        }, INTERVALO_DA_MEMORIA_MS)
      : undefined;
  try {
    const partes: Uint8Array[] = [];
    let total = 0;
    for await (const parte of filho.stdout) {
      total += parte.length;
      if (total > saidaMaxima) {
        encerrar('SAIDA');
        break;
      }
      partes.push(parte);
    }
    const codigo = await filho.exited;
    if (motivo !== null) return { ok: false, motivo };
    // Encerrado por sinal que não é nosso: o sistema ou o próprio Bun, por falta de memória.
    if (filho.signalCode !== null) return { ok: false, motivo: 'MEMORIA' };
    if (codigo !== 0) throw new Error(`leitura isolada terminou com o código ${codigo}`);
    return { ok: true, saida: JSON.parse(Buffer.concat(partes).toString('utf8')) };
  } finally {
    clearTimeout(prazo);
    clearInterval(vigia);
    filho.kill('SIGKILL');
  }
}
