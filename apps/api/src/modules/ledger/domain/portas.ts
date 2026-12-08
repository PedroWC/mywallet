/** RN-LAN-09; a Fase 4 implementa a consulta real. */
export interface FaturaFechadaGateway {
  emFaturaFechada(lancamentoId: number): Promise<boolean>;
}

export class FaturaFechadaSempreAberta implements FaturaFechadaGateway {
  async emFaturaFechada(_lancamentoId: number): Promise<boolean> {
    return false;
  }
}
