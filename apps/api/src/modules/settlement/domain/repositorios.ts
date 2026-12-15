import type { Centavos } from '../../../shared-kernel';
import type { Acerto, DadosAcerto } from './acerto';

export interface RepositorioAcertos {
  inserir(d: DadosAcerto): Promise<number>;
  buscar(id: number): Promise<Acerto | null>;
  excluir(id: number): Promise<void>;
  totaisPorResponsavel(): Promise<{ responsavelId: number; recebidos: Centavos; pagos: Centavos }[]>;
  /** Mais recentes primeiro (data e id decrescentes). */
  doResponsavel(responsavelId: number, limite: number): Promise<Acerto[]>;
}

export interface RepositorioIdempotenciaAcerto {
  reservar(
    chave: string,
    hash: string,
  ): Promise<{ reservada: true } | { reservada: false; hash: string; acertoId: number | null }>;
  vincular(chave: string, acertoId: number): Promise<void>;
}

export interface RepositoriosSettlement {
  acertos: RepositorioAcertos;
  idempotencia: RepositorioIdempotenciaAcerto;
}
