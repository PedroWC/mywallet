import { formatarCompetenciaCurta } from '@extrato/shared';
import { Link } from 'react-router-dom';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Icone } from '../../components/Icone';
import { GrupoDeLista, LinhaDeLista } from '../../components/LinhaDeLista';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import { useFaturas } from './api';
import { ROTULO_STATUS_FATURA } from './rotulos';

const T = textos.faturas;

export function PaginaFaturas() {
  const formatarBRL = useFormatarBRL();
  const consulta = useFaturas();
  const acao = (
    <Link to="/faturas/importar" className={`${BOTAO_PRIMARIO} inline-flex items-center`}>
      {T.importar}
    </Link>
  );
  const itens = [...(consulta.data?.itens ?? [])].sort((a, b) =>
    a.competencia === b.competencia ? b.id - a.id : b.competencia.localeCompare(a.competencia),
  );
  const grupos = new Map<string, typeof itens>();
  for (const f of itens) grupos.set(f.competencia, [...(grupos.get(f.competencia) ?? []), f]);
  return (
    <section className="flex flex-col gap-4">
      <h1>{T.titulo}</h1>
      {consulta.data && itens.length > 0 && <div>{acao}</div>}
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.vazio, acao }}>
        {[...grupos].map(([competencia, doMes]) => (
          <GrupoDeLista key={competencia} titulo={formatarCompetenciaCurta(competencia)}>
            {doMes.map((f) => (
              <LinhaDeLista
                key={f.id}
                para={`/faturas/${f.id}`}
                icone="fatura"
                titulo={f.meioPagamento.nome}
                subtitulo={[
                  `${T.diferenca} ${formatarBRL(f.diferenca)}`,
                  f.pendencias > 0 ? T.pendencias(f.pendencias) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                rotuloAcessivel={`${f.meioPagamento.nome} · ${formatarCompetenciaCurta(f.competencia)}, ${ROTULO_STATUS_FATURA[f.status]}`}
                direita={
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                      f.status === 'FECHADA'
                        ? 'bg-ok-suave text-ok-texto'
                        : 'bg-alerta-suave text-alerta-texto'
                    }`}
                  >
                    <Icone nome={f.status === 'FECHADA' ? 'check' : 'relogio'} className="size-3.5" />
                    {ROTULO_STATUS_FATURA[f.status]}
                  </span>
                }
              />
            ))}
          </GrupoDeLista>
        ))}
      </EstadoConsulta>
    </section>
  );
}
