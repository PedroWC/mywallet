import { type ConvencaoCompetencia, ErroDeNegocio, falha, ok, type Result } from '../../../shared-kernel';
import { fusoInvalido, percentuaisInvalidos } from './erros';

export interface Preferencias {
  toleranciaDias: number;
  fuso: string;
  modoOrcamento: boolean;
  incluirTerceirosNoSaldo: boolean;
  usarLlm: boolean;
  /** Mês em que a fatura do cartão mora: o do fechamento ou o do início do ciclo (RN-LAN-03). */
  convencaoCompetencia: ConvencaoCompetencia;
  /** RN-TET-01: mostra os tetos por categoria; nasce desligado. */
  tetoPorCategoria: boolean;
  /** Percentuais 50/30/20 (RN-ORC-03): inteiros que somam 100. */
  pctNecessidades: number;
  pctDesejos: number;
  pctPoupanca: number;
  /** RN-LEM-01: lembretes de vencimento por e-mail. */
  lembrarFaturas: boolean;
  lembrarFixos: boolean;
}

type CampoOpcional =
  | 'pctNecessidades'
  | 'pctDesejos'
  | 'pctPoupanca'
  | 'convencaoCompetencia'
  | 'lembrarFaturas'
  | 'lembrarFixos'
  | 'tetoPorCategoria';

/** Entrada de atualização: campos opcionais ausentes mantêm o gravado. */
export type EntradaPreferencias = Omit<Preferencias, CampoOpcional> &
  Partial<Pick<Preferencias, CampoOpcional>>;

export function ehFusoValido(f: string): boolean {
  if (f.length < 1 || f.length > 40) return false;
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: f });
    return true;
  } catch {
    return false;
  }
}

export function validarPreferencias(p: Preferencias): Result<Preferencias> {
  if (!Number.isInteger(p.toleranciaDias) || p.toleranciaDias < 0 || p.toleranciaDias > 10) {
    const mensagem = 'Use um valor entre 0 e 10.';
    return falha(
      new ErroDeNegocio('VALIDACAO', 'ENTRADA_INVALIDA', mensagem, {
        erros: [{ campo: 'toleranciaDias', mensagem }],
      }),
    );
  }
  if (!ehFusoValido(p.fuso)) return falha(fusoInvalido());
  if (p.pctNecessidades + p.pctDesejos + p.pctPoupanca !== 100) return falha(percentuaisInvalidos());
  return ok({ ...p });
}
