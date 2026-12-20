import { BarraProporcao } from '../../components/BarraProporcao';
import { Icone } from '../../components/Icone';
import { TanqueDeDias } from '../../components/TanqueDeDias';
import { Valor } from '../../components/Valor';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import type { Disponivel } from './disponivel';

const T = textos.mes;

function chamada(d: Disponivel, mes: string) {
  if (d.periodo === 'ATUAL') {
    return d.valor <= 0
      ? { texto: T.heroiEstourado(mes), centavos: -d.valor, alerta: true }
      : { texto: T.heroiAtual(mes), centavos: d.valor, alerta: false };
  }
  if (d.periodo === 'PASSADO') {
    return d.valor >= 0
      ? { texto: T.heroiSobrou(mes), centavos: d.valor, alerta: false }
      : { texto: T.heroiFaltou(mes), centavos: -d.valor, alerta: true };
  }
  return { texto: T.heroiFuturo(mes), centavos: d.valor, alerta: d.valor < 0 };
}

/** RN-MES-07: o que ainda pode ser gasto no mês, dias restantes, ritmo e leitura do mês. */
export function HeroiMes({
  mes,
  d,
  gastoPorDia,
  projecao,
  receitas,
  fixosPendentes,
}: {
  mes: string;
  d: Disponivel;
  gastoPorDia: number | null;
  projecao: number | null;
  receitas: number;
  fixosPendentes: number;
}) {
  const c = chamada(d, mes);
  const mostraTanque = d.periodo === 'ATUAL' && d.valor > 0 && d.diasRestantes !== null && d.porDia !== null;
  const mostraRitmo = d.periodo === 'ATUAL' && gastoPorDia !== null;
  const limite = d.porDia;
  return (
    <section aria-labelledby="titulo-disponivel" className="pt-2">
      <p id="titulo-disponivel" className="text-lg text-texto-2">
        {c.texto}
      </p>
      <p className="mt-1">
        <Valor centavos={c.centavos} tamanho="heroi" tom={c.alerta ? 'alerta' : 'heroi'} />
      </p>

      {mostraTanque && (
        <div className="mt-6">
          <p className="flex items-baseline justify-between gap-3 text-sm text-texto-2">
            <span>{T.diasRestantes(d.diasRestantes as number)}</span>
            <span>
              <Valor centavos={d.porDia as number} tamanho="pequeno" tom="ok" className="font-medium" />{' '}
              <span>{T.porDia}</span>
            </span>
          </p>
          <div className="mt-2">
            <TanqueDeDias dias={d.diasRestantes as number} />
          </div>
        </div>
      )}

      {mostraRitmo && (
        <div className="mt-5">
          <p className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-texto-2">
              <span>{T.ritmoAtual}</span>{' '}
              <Valor centavos={gastoPorDia} tamanho="pequeno" className="font-medium text-texto" />
              /dia
            </span>
            {d.ritmoAcima && (
              <span className="flex items-center gap-1 font-semibold text-alerta-texto">
                <Icone nome="alerta" className="size-4" />
                <span>{T.acimaDoLimite}</span>
              </span>
            )}
          </p>
          <BarraProporcao
            className="mt-2"
            total={Math.max(gastoPorDia, limite ?? 0)}
            partes={
              limite === null
                ? [{ valor: gastoPorDia, tom: 'marca' }]
                : [
                    { valor: Math.min(gastoPorDia, limite), tom: 'ok' },
                    { valor: Math.max(0, gastoPorDia - limite), tom: 'alerta' },
                  ]
            }
          />
        </div>
      )}

      <Leitura d={d} projecao={projecao} receitas={receitas} fixosPendentes={fixosPendentes} />
    </section>
  );
}

function Leitura({
  d,
  projecao,
  receitas,
  fixosPendentes,
}: {
  d: Disponivel;
  projecao: number | null;
  receitas: number;
  fixosPendentes: number;
}) {
  const formatarBRL = useFormatarBRL();
  const uso = d.periodo === 'ATUAL' && d.usoRenda !== null && d.mesDecorrido !== null;
  if (!uso && projecao === null) return null;
  return (
    <p className="mt-5 text-base leading-relaxed text-texto-2">
      {uso && <span>{T.usoDaRenda(d.usoRenda as number, d.mesDecorrido as number)} </span>}
      {projecao !== null && (
        <span>
          {receitas > 0 && d.projecaoAcimaReceita
            ? T.projecaoAcima(formatarBRL(projecao), formatarBRL(receitas))
            : T.projecaoNormal(formatarBRL(projecao))}
        </span>
      )}
      {projecao !== null && fixosPendentes > 0 && <span> {T.projecaoSemFixos}</span>}
    </p>
  );
}
