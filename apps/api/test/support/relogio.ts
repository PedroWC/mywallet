import type { Relogio } from '../../src/shared-kernel';
import { relogioFixo } from '../../src/shared-kernel';

export function relogioAjustavel(inicioIso: string): Relogio & {
  avancar(ms: number): void;
  definir(iso: string): void;
} {
  let atual = relogioFixo(inicioIso);
  return {
    agora: () => atual.agora(),
    hoje: () => atual.hoje(),
    avancar(ms: number) {
      atual = relogioFixo(new Date(atual.agora().getTime() + ms).toISOString());
    },
    definir(iso: string) {
      atual = relogioFixo(iso);
    },
  };
}
