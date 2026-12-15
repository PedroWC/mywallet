import { formatarBRL, formatarCompetenciaCurta } from '@extrato/shared';
import { Link } from 'react-router-dom';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { textos } from '../../lib/textos';
import { useFaturas } from './api';
import { ROTULO_STATUS_FATURA } from './rotulos';

const T = textos.faturas;

export function PaginaFaturas() {
  const consulta = useFaturas();
  const acao = (
    <Link to="/faturas/importar" className={`${BOTAO_PRIMARIO} inline-flex items-center`}>
      {T.importar}
    </Link>
  );
  const itens = [...(consulta.data?.itens ?? [])].sort((a, b) =>
    a.competencia === b.competencia ? b.id - a.id : b.competencia.localeCompare(a.competencia),
  );
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{T.titulo}</h1>
      {consulta.data && itens.length > 0 && <div>{acao}</div>}
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.vazio, acao }}>
        <ul className="flex flex-col gap-2">
          {itens.map((f) => (
            <li key={f.id}>
              <Link
                to={`/faturas/${f.id}`}
                className="flex min-h-11 flex-col gap-1 rounded-md border border-slate-300 p-3 dark:border-slate-700"
              >
                <span className="font-medium">
                  {f.meioPagamento.nome} · {formatarCompetenciaCurta(f.competencia)}
                </span>
                <span className="text-sm">{ROTULO_STATUS_FATURA[f.status]}</span>
                <span className="text-sm">
                  {T.diferenca} {formatarBRL(f.diferenca)}
                </span>
                {f.pendencias > 0 && <span className="text-sm">{T.pendencias(f.pendencias)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </EstadoConsulta>
    </section>
  );
}
