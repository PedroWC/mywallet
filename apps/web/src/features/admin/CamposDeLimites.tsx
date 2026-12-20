import type { LimitesDto, RecursoLimitadoDto } from '@extrato/shared';
import { CampoTexto } from '../../components/CampoTexto';
import { textos } from '../../lib/textos';

export const RECURSOS: RecursoLimitadoDto[] = [
  'lancamentosPorMes',
  'faturasPorMes',
  'mesesDeHistorico',
  'meiosPagamento',
  'responsaveis',
  'veiculos',
  'recorrencias',
  'etiquetas',
  'tokensApi',
];

export type TextosDeLimites = Record<RecursoLimitadoDto, string>;

export const limitesParaTextos = (l: LimitesDto): TextosDeLimites =>
  Object.fromEntries(RECURSOS.map((r) => [r, l[r] === undefined ? '' : String(l[r])])) as TextosDeLimites;

/** Campo vazio = sem limite (chave ausente); o resto vai ao schema do servidor. */
export function textosParaLimites(t: TextosDeLimites): LimitesDto {
  const l: LimitesDto = {};
  for (const r of RECURSOS) {
    const v = t[r].trim();
    if (v !== '') l[r] = Number(v);
  }
  return l;
}

/** Um campo numérico por recurso limitado (ADR-18), com rótulo próprio. */
export function CamposDeLimites({
  valores,
  aoMudar,
}: {
  valores: TextosDeLimites;
  aoMudar(r: RecursoLimitadoDto, v: string): void;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
      {RECURSOS.map((r) => (
        <CampoTexto
          key={r}
          rotulo={textos.plano.recursos[r]}
          type="number"
          inputMode="numeric"
          min={0}
          value={valores[r]}
          onChange={(e) => aoMudar(r, e.target.value)}
        />
      ))}
    </div>
  );
}
