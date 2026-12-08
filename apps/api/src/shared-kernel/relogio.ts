import type { DataCivil } from './data-civil';

export const FUSO_PADRAO = 'America/Campo_Grande';

export interface Relogio {
  agora(): Date;
  hoje(): DataCivil;
}

export function dataNoFuso(instante: Date, fuso: string): DataCivil {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instante);
}

export function relogioDoSistema(fuso: string = FUSO_PADRAO): Relogio {
  return {
    agora: () => new Date(),
    hoje: () => dataNoFuso(new Date(), fuso),
  };
}

export function relogioFixo(instanteIso: string, fuso: string = FUSO_PADRAO): Relogio {
  const instante = new Date(instanteIso);
  if (Number.isNaN(instante.getTime())) {
    throw new RangeError(`Instante inválido: ${instanteIso}`);
  }
  return {
    agora: () => new Date(instante.getTime()),
    hoje: () => dataNoFuso(instante, fuso),
  };
}
