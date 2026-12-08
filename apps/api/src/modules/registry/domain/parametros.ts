import { ErroDeNegocio, falha, ok, type Result } from '../../../shared-kernel';
import { fusoInvalido } from './erros';

export interface Preferencias {
  toleranciaDias: number;
  fuso: string;
  modoOrcamento: boolean;
  incluirTerceirosNoSaldo: boolean;
  usarLlm: boolean;
}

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
  return ok({ ...p });
}
