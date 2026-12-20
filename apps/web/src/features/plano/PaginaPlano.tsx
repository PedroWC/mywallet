import type { MeuPlanoDto, RecursoLimitadoDto } from '@extrato/shared';
import { useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { BOTAO_SECUNDARIO, SUPERFICIE } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { mensagemDoErro } from '../../lib/erros';
import { formatarDataHora } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useMeuPlano, usePedirAmpliacao } from './api';

const T = textos.plano;

/** B4: 100% = limite atingido; a partir de 80% = perto do limite. */
function recursosNoLimite(plano: MeuPlanoDto): { cheios: RecursoLimitadoDto[]; perto: RecursoLimitadoDto[] } {
  const cheios: RecursoLimitadoDto[] = [];
  const perto: RecursoLimitadoDto[] = [];
  for (const r of ORDEM) {
    const limite = plano.limites[r];
    const uso = r === 'mesesDeHistorico' ? undefined : plano.uso[r];
    if (limite === undefined || uso === undefined) continue;
    if (uso >= limite) cheios.push(r);
    else if (limite > 0 && uso / limite >= 0.8) perto.push(r);
  }
  return { cheios, perto };
}

const ORDEM: RecursoLimitadoDto[] = [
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

function Linha({ recurso, plano }: { recurso: RecursoLimitadoDto; plano: MeuPlanoDto }) {
  const limite = plano.limites[recurso];
  const uso = recurso === 'mesesDeHistorico' ? undefined : plano.uso[recurso];
  const texto =
    limite === undefined ? T.semLimite : uso === undefined ? String(limite) : T.usoDe(uso, limite);
  const cheio = limite !== undefined && uso !== undefined && uso >= limite;
  return (
    <li className="flex min-h-12 items-center justify-between gap-3 px-4 py-2">
      <span>{T.recursos[recurso]}</span>
      <span className={cheio ? 'font-bold' : 'text-texto-2'}>
        {texto}
        {cheio && <span className="sr-only"> (limite atingido)</span>}
      </span>
    </li>
  );
}

function AvisosDeLimite({ plano }: { plano: MeuPlanoDto }) {
  const { cheios, perto } = recursosNoLimite(plano);
  const pedir = usePedirAmpliacao();
  const { anunciar } = useAvisos();
  const [erro, setErro] = useState<string | null>(null);
  async function pedirAmpliacao() {
    setErro(null);
    try {
      await pedir.mutateAsync(cheios[0] ? { recurso: cheios[0] } : {});
      anunciar(T.ampliacaoPedida);
    } catch (x) {
      setErro(mensagemDoErro(x));
    }
  }
  const nomes = (l: RecursoLimitadoDto[]) => l.map((r) => T.recursos[r]).join(', ');
  return (
    <>
      {cheios.length > 0 && <Aviso tom="erro">{T.limiteAtingido(nomes(cheios))}</Aviso>}
      {perto.length > 0 && <Aviso tom="info">{T.pertoDoLimite(nomes(perto))}</Aviso>}
      {cheios.length > 0 && (
        <button
          type="button"
          className={BOTAO_SECUNDARIO}
          disabled={pedir.isPending}
          onClick={() => void pedirAmpliacao()}
        >
          {T.pedirAmpliacao}
        </button>
      )}
      {erro && <Aviso tom="erro">{erro}</Aviso>}
    </>
  );
}

/** ADR-18, RN-PLA-05: o usuário vê o plano, o status e o uso de cada limite. */
export function PaginaPlano() {
  const consulta = useMeuPlano();
  const plano = consulta.data;
  return (
    <section className="flex flex-col gap-4">
      <h1>{T.titulo}</h1>
      <p className="text-sm text-texto-2">{T.ajuda}</p>
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.ajuda }}>
        {plano && (
          <>
            <div className={`${SUPERFICIE} flex flex-col gap-1 px-4 py-3`}>
              <p className="text-lg font-bold">{plano.plano.nome}</p>
              <p className="text-sm text-texto-2">{T.status[plano.status]}</p>
              {plano.cortesiaAte && (
                <p className="text-sm text-texto-2">{T.cortesiaAte(formatarDataHora(plano.cortesiaAte))}</p>
              )}
            </div>
            <AvisosDeLimite plano={plano} />
            {plano.status === 'SOMENTE_LEITURA' && <Aviso tom="info">{T.avisoSomenteLeitura}</Aviso>}
            <ul className={`${SUPERFICIE} divide-y divide-linha`} aria-label="Limites e uso">
              {ORDEM.map((r) => (
                <Linha key={r} recurso={r} plano={plano} />
              ))}
            </ul>
          </>
        )}
      </EstadoConsulta>
    </section>
  );
}
