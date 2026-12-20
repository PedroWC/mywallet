import { type Centavos, dividirEmPartesIguais, type ParteDaDivisao } from '@extrato/shared';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';

const T = textos.lancamento.divisao;

export interface ResponsavelDaDivisao {
  id: number;
  nome: string;
}

export interface BlocoDivisaoProps {
  total: Centavos;
  principalId: number | null;
  responsaveis: readonly ResponsavelDaDivisao[];
  partes: readonly ParteDaDivisao[];
  onChange(partes: ParteDaDivisao[]): void;
}

/** Mensagem de erro da divisão no cliente (o servidor valida de novo, RN-DIV-01..03). */
export function erroDaDivisao(
  partes: readonly ParteDaDivisao[],
  total: Centavos,
  principalId: number | null,
): string | null {
  if (partes.length === 0) return null;
  if (partes.length < 2) return T.minimoDois;
  if (principalId !== null && !partes.some((p) => p.responsavelId === principalId)) return T.principalAusente;
  const soma = partes.reduce((s, p) => s + p.valor, 0);
  return soma === total ? null : T.somaDiferente;
}

/** T2-O3 #10: dividir o lançamento entre responsáveis, por partes iguais ou por valor de cada um. */
export function BlocoDivisao({ total, principalId, responsaveis, partes, onChange }: BlocoDivisaoProps) {
  const formatarBRL = useFormatarBRL();
  const soma = partes.reduce((s, p) => s + p.valor, 0);
  const erro = erroDaDivisao(partes, total, principalId);
  const ids = partes.map((p) => p.responsavelId);

  function alternar(id: number) {
    const novos = ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];
    // Principal primeiro: o resto de centavos fica com ele (RN-DIV-02).
    novos.sort((a, b) => (a === principalId ? -1 : b === principalId ? 1 : 0));
    onChange(novos.length === 0 ? [] : dividirEmPartesIguais(total, novos));
  }

  function mudarValor(id: number, texto: string) {
    const digitos = texto.replace(/\D/g, '');
    const valor = digitos === '' ? 0 : Number(digitos);
    onChange(partes.map((p) => (p.responsavelId === id ? { ...p, valor } : p)));
  }

  return (
    <fieldset className="flex flex-col gap-2 rounded-lg border border-linha p-3">
      <legend className="px-1 text-sm font-medium">{T.titulo}</legend>
      <p className="text-sm text-texto-2">{T.ajuda}</p>
      <ul className="flex flex-col gap-1">
        {responsaveis.map((r) => {
          const parte = partes.find((p) => p.responsavelId === r.id);
          return (
            <li key={r.id} className="flex min-h-11 items-center justify-between gap-3">
              <label className="flex min-h-11 flex-1 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={parte !== undefined}
                  onChange={() => alternar(r.id)}
                />
                {r.nome}
              </label>
              {parte && (
                <input
                  aria-label={T.valorDe(r.nome)}
                  inputMode="numeric"
                  className="min-h-11 w-32 rounded-lg border border-campo bg-superficie px-2 text-right tabular-nums"
                  value={formatarBRL(parte.valor)}
                  onChange={(e) => mudarValor(r.id, e.target.value)}
                />
              )}
            </li>
          );
        })}
      </ul>
      {partes.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <button
            type="button"
            className="min-h-11 font-medium underline focus-visible:outline-2 focus-visible:outline-offset-2"
            onClick={() => onChange(dividirEmPartesIguais(total, ids))}
          >
            {T.partesIguais}
          </button>
          <span>{T.soma(formatarBRL(soma), formatarBRL(total))}</span>
        </div>
      )}
      {erro && (
        <p role="alert" className="text-sm text-perigo">
          {erro}
        </p>
      )}
    </fieldset>
  );
}
