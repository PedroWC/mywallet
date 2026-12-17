import { formatarBRL } from '@extrato/shared';

export type TamanhoValor = 'heroi' | 'grande' | 'normal' | 'pequeno';
export type TomValor = 'neutro' | 'ok' | 'alerta' | 'heroi';

const TAMANHO: Record<TamanhoValor, string> = {
  heroi: 'text-[clamp(2rem,11vw,2.75rem)] font-bold leading-none tracking-tight',
  grande: 'text-2xl font-bold',
  normal: 'text-base font-medium',
  pequeno: 'text-sm',
};

const TOM: Record<TomValor, string> = {
  neutro: '',
  ok: 'text-ok-texto',
  alerta: 'text-alerta-texto',
  heroi: 'text-heroi',
};

/** Valor em reais a partir de centavos, em fonte monoespaçada; negativo com o sinal tipográfico U+2212. */
export function Valor({
  centavos,
  tamanho = 'normal',
  tom = 'neutro',
  sinal = false,
  className,
}: {
  centavos: number;
  tamanho?: TamanhoValor;
  tom?: TomValor;
  sinal?: boolean;
  className?: string;
}) {
  const texto = formatarBRL(centavos);
  const exibido = texto.startsWith('-') ? `−${texto.slice(1)}` : sinal && centavos > 0 ? `+${texto}` : texto;
  return (
    <span
      className={`whitespace-nowrap font-mono tabular-nums ${TAMANHO[tamanho]} ${TOM[tom]} ${className ?? ''}`.trim()}
    >
      {exibido}
    </span>
  );
}
