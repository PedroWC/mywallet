import { textos } from '../lib/textos';
import { Icone } from './Icone';

const MES = /^(\d{4})-(\d{2})$/;

function partes(v: string): { ano: number; mes: number } {
  const m = MES.exec(v);
  return { ano: Number(m?.[1] ?? 1970), mes: Number(m?.[2] ?? 1) };
}

const juntar = (ano: number, mes: number) => `${ano}-${String(mes).padStart(2, '0')}`;

function somar(v: string, delta: number): string {
  const { ano, mes } = partes(v);
  const total = ano * 12 + (mes - 1) + delta;
  return juntar(Math.floor(total / 12), (total % 12) + 1);
}

/** "dezembro de 2026", sem depender do fuso do aparelho. */
export function rotuloDoMes(v: string): string {
  const { ano, mes } = partes(v);
  return new Date(Date.UTC(ano, mes - 1, 1)).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Mês e ano em `AAAA-MM`, no lugar do `type="month"` (que o navegador mostra em inglês). */
export function SeletorDeMes({
  rotulo,
  valor,
  onChange,
  min,
  max,
}: {
  rotulo: string;
  valor: string;
  onChange(valor: string): void;
  min?: string;
  max?: string;
}) {
  const anterior = somar(valor, -1);
  const proximo = somar(valor, 1);
  const botao =
    'flex min-h-11 min-w-11 items-center justify-center rounded-full border border-campo bg-superficie disabled:opacity-40';
  return (
    <fieldset className="m-0 flex min-w-0 items-center justify-between gap-2 border-0 p-0">
      <legend className="sr-only">{rotulo}</legend>
      <button
        type="button"
        aria-label={textos.seletorDeMes.anterior}
        disabled={min !== undefined && anterior < min}
        onClick={() => onChange(anterior)}
        className={botao}
      >
        <Icone nome="voltar" />
      </button>
      <span aria-live="polite" className="min-w-0 flex-1 text-center font-semibold first-letter:uppercase">
        {rotuloDoMes(valor)}
      </span>
      <button
        type="button"
        aria-label={textos.seletorDeMes.proximo}
        disabled={max !== undefined && proximo > max}
        onClick={() => onChange(proximo)}
        className={botao}
      >
        <Icone nome="chevron" />
      </button>
    </fieldset>
  );
}
