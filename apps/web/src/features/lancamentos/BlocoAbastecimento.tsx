import type { AbastecimentoDto, Combustivel, VeiculoDto } from '@extrato/shared';
import { useEffect } from 'react';
import { CampoTexto } from '../../components/CampoTexto';
import { CLASSE_SELECT, SUPERFICIE } from '../../components/classes';
import { formatarData, hojeNoFuso } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useEstatisticasVeiculo } from '../veiculo/api';
import { formatarKm, formatarPrecoCampo, inicioDoPeriodo, precoDoAbastecimento } from '../veiculo/formatar';

const T = textos.lancamento.abastecimento;
const COMBUSTIVEIS: Combustivel[] = ['GASOLINA', 'ETANOL', 'DIESEL', 'GNV', 'OUTRO'];

/** Estado em texto do bloco; vira `abastecimento` do corpo em `FormLancamento`. */
export interface EstadoAbastecimento {
  veiculoId: string;
  km: string;
  preco: string;
  cheio: boolean;
  litros: string;
  combustivel: string;
  detalhes: boolean;
}

export const ABASTECIMENTO_VAZIO: EstadoAbastecimento = {
  veiculoId: '',
  km: '',
  preco: '',
  cheio: true,
  litros: '',
  combustivel: '',
  detalhes: false,
};

export function estadoDoAbastecimento(a: AbastecimentoDto | null | undefined): EstadoAbastecimento {
  if (!a) return ABASTECIMENTO_VAZIO;
  return {
    veiculoId: String(a.veiculo.id),
    km: String(a.odometroKm),
    preco: formatarPrecoCampo(a.precoLitro),
    cheio: a.tanqueCheio,
    litros: formatarPrecoCampo(a.litros),
    combustivel: a.combustivel,
    detalhes: false,
  };
}

export interface ErrosAbastecimento {
  km?: string | undefined;
  preco?: string | undefined;
  litros?: string | undefined;
}

/**
 * RF-VEI (F2, opção A): grupo de campos depois da Categoria. O preço vem do último abastecimento
 * do veículo, mas só quando o campo ainda está vazio; o km nunca é preenchido (só referência).
 */
export function BlocoAbastecimento({
  veiculos,
  valor,
  onChange,
  erros,
}: {
  veiculos: VeiculoDto[];
  valor: EstadoAbastecimento;
  onChange(v: EstadoAbastecimento): void;
  erros: ErrosAbastecimento;
}) {
  const veiculoId = valor.veiculoId === '' ? undefined : Number(valor.veiculoId);
  const hoje = hojeNoFuso();
  const estatisticas = useEstatisticasVeiculo(veiculoId, inicioDoPeriodo(hoje, 12), hoje);
  const ultimo = estatisticas.data?.abastecimentos.at(-1);

  // biome-ignore lint/correctness/useExhaustiveDependencies: preenche uma vez, quando o último chega e o campo está vazio.
  useEffect(() => {
    if (ultimo && valor.preco === '' && ultimo.litrosMl > 0) {
      onChange({ ...valor, preco: formatarPrecoCampo(precoDoAbastecimento(ultimo.valor, ultimo.litrosMl)) });
    }
  }, [ultimo?.lancamentoId]);

  const escolhido = veiculos.find((v) => String(v.id) === valor.veiculoId);
  const mudar = (parte: Partial<EstadoAbastecimento>) => onChange({ ...valor, ...parte });

  return (
    <fieldset className={`${SUPERFICIE} flex flex-col gap-3 p-3`}>
      <legend className="px-1 text-sm font-semibold">{T.titulo}</legend>
      <div className="flex flex-col gap-1">
        <label htmlFor="abast-veiculo" className="text-sm font-medium">
          {T.veiculo}
        </label>
        <select
          id="abast-veiculo"
          className={CLASSE_SELECT}
          value={valor.veiculoId}
          onChange={(e) => onChange({ ...ABASTECIMENTO_VAZIO, veiculoId: e.target.value })}
        >
          <option value="">{T.nenhum}</option>
          {veiculos.map((v) => (
            <option key={v.id} value={v.id}>
              {v.nome}
            </option>
          ))}
        </select>
      </div>
      {escolhido && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <CampoTexto
              rotulo={T.km}
              inputMode="numeric"
              autoComplete="off"
              value={valor.km}
              erro={erros.km}
              onChange={(e) => mudar({ km: e.target.value.replace(/\D/g, '') })}
            />
            <CampoTexto
              rotulo={T.preco}
              inputMode="decimal"
              autoComplete="off"
              value={valor.preco}
              erro={erros.preco}
              onChange={(e) => mudar({ preco: e.target.value })}
            />
          </div>
          {ultimo && (
            <p className="text-sm text-texto-2">
              {T.ultimoKm(formatarKm(ultimo.odometroKm), formatarData(ultimo.data))}
            </p>
          )}
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="size-5"
              checked={valor.cheio}
              onChange={(e) => mudar({ cheio: e.target.checked })}
            />
            {T.tanqueCheio}
          </label>
          <button
            type="button"
            aria-expanded={valor.detalhes}
            onClick={() => mudar({ detalhes: !valor.detalhes })}
            className="min-h-11 self-start text-sm font-medium text-link underline"
          >
            {T.litrosECombustivel}
          </button>
          {valor.detalhes && (
            <div className="grid grid-cols-2 gap-3">
              <CampoTexto
                rotulo={T.litros}
                inputMode="decimal"
                autoComplete="off"
                value={valor.litros}
                erro={erros.litros}
                onChange={(e) => mudar({ litros: e.target.value })}
              />
              <div className="flex flex-col gap-1">
                <label htmlFor="abast-combustivel" className="text-sm font-medium">
                  {T.combustivel}
                </label>
                <select
                  id="abast-combustivel"
                  className={CLASSE_SELECT}
                  value={valor.combustivel || escolhido.combustivelPadrao}
                  onChange={(e) => mudar({ combustivel: e.target.value })}
                >
                  {COMBUSTIVEIS.map((c) => (
                    <option key={c} value={c}>
                      {textos.cadastros.combustiveis[c]}
                    </option>
                  ))}
                </select>
              </div>
              <p className="col-span-2 text-sm text-texto-2">{T.litrosDica}</p>
            </div>
          )}
        </>
      )}
    </fieldset>
  );
}
