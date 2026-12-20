import { formatarBRL } from '@extrato/shared';
import { useModoDiscreto, VALOR_OCULTO } from '../lib/modo-discreto';
import { textos } from '../lib/textos';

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
  const { oculto } = useModoDiscreto();
  const texto = formatarBRL(centavos);
  const exibido = texto.startsWith('-') ? `−${texto.slice(1)}` : sinal && centavos > 0 ? `+${texto}` : texto;
  const classes =
    `whitespace-nowrap font-mono tabular-nums ${TAMANHO[tamanho]} ${TOM[tom]} ${className ?? ''}`.trim();
  // Modo discreto (#4): o valor sai do DOM; o leitor de tela ouve só "valor oculto".
  if (oculto) {
    return (
      <span className={classes}>
        <span aria-hidden="true">{VALOR_OCULTO}</span>
        <span className="sr-only">{textos.modoDiscreto.valorOculto}</span>
      </span>
    );
  }
  return <span className={classes}>{exibido}</span>;
}
