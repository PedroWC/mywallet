import {
  type FuncionalidadeDto,
  formatarBRL,
  type PlanosPublicosDto,
  type RecursoLimitadoDto,
} from '@extrato/shared';
import { Link } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { BOTAO_PRIMARIO, LINK, SUPERFICIE } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { textos } from '../../lib/textos';
import { useSessao } from '../auth/ProvedorSessao';
import { LinksLegais } from '../cadastro/LinksLegais';
import { usePlanosPublicos } from './api';

const T = textos.planos;
const RECURSOS = Object.keys(textos.plano.recursos) as RecursoLimitadoDto[];
const FUNCIONALIDADES = Object.keys(textos.funcionalidades) as FuncionalidadeDto[];
const simOuNao = (v: boolean) => (v ? T.sim : T.nao);

function linhasDaTabela(planos: PlanosPublicosDto['planos']): { rotulo: string; valores: string[] }[] {
  const incluidas = FUNCIONALIDADES.map((f) => ({
    f,
    rotulo: textos.funcionalidades[f],
    planos: planos.map((p) => p.funcionalidades[f] !== false),
    // D-03: o modo 50/30/20 só é citado quando diferencia os planos.
  })).filter(({ f, planos: v }) => f !== 'modo503020' || new Set(v).size > 1);
  return [
    ...RECURSOS.filter((r) => planos.some((p) => p.limites[r] !== undefined)).map((r) => ({
      rotulo: textos.plano.recursos[r],
      valores: planos.map((p) =>
        p.limites[r] === undefined ? textos.plano.semLimite : String(p.limites[r]),
      ),
    })),
    ...incluidas.map((l) => ({ rotulo: l.rotulo, valores: l.planos.map(simOuNao) })),
    { rotulo: T.exportar, valores: planos.map(() => T.sim) },
  ];
}

function Comparacao({ planos }: { planos: PlanosPublicosDto['planos'] }) {
  return (
    <table className={`${SUPERFICIE} w-full table-fixed border-collapse text-sm`}>
      <caption className="sr-only">{T.tabela}</caption>
      <thead>
        <tr>
          <td className="w-2/5" />
          {planos.map((p) => (
            <th key={p.id} scope="col" className="px-2 py-3 text-left align-top text-base">
              {p.nome}
              <span className="block text-sm font-normal text-texto-2">
                {p.precoMensalCentavos === null
                  ? T.gratis
                  : textos.plano.porMes(formatarBRL(p.precoMensalCentavos))}
              </span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {linhasDaTabela(planos).map((l) => (
          <tr key={l.rotulo} className="border-t border-linha">
            <th scope="row" className="px-3 py-3 text-left font-normal">
              {l.rotulo}
            </th>
            {l.valores.map((v, i) => (
              <td key={planos[i]?.id} className="px-2 py-3 font-medium">
                {v}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** B4, D-13: página pública de preços, com quem vende (Decreto 7.962/2013). Sem venda, sem preço (CA-X03). */
export function PaginaPlanosPublica() {
  const consulta = usePlanosPublicos();
  const logada = useSessao().status === 'autenticado';
  const d = consulta.data;
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-4 bg-fundo p-4 pb-12">
      <div className="flex items-center justify-between pt-4">
        <p className="text-xl font-bold">{textos.marca}</p>
        <Link to={logada ? '/mais/plano' : '/entrar'} className={LINK}>
          {logada ? textos.plano.titulo : textos.auth.entrar}
        </Link>
      </div>
      <h1>{T.titulo}</h1>
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.indisponivel }}>
        {d && !d.vendaAtiva && <Aviso tom="info">{T.indisponivel}</Aviso>}
        {d?.vendaAtiva && (
          <>
            <Comparacao planos={d.planos} />
            <Link to={logada ? '/mais/plano' : '/cadastro'} className={BOTAO_PRIMARIO}>
              {logada ? textos.plano.verMeuPlano : textos.auth.criarConta}
            </Link>
            {d.diasTeste !== null && <p>{T.teste(d.diasTeste)}</p>}
            <p>
              {T.pagamento} {textos.plano.desistenciaResumo}
            </p>
            {d.fornecedor && (
              <section aria-labelledby="titulo-fornecedor" className="flex flex-col gap-1 text-sm">
                <h2 id="titulo-fornecedor" className="text-base font-bold">
                  {T.quemVende}
                </h2>
                <p>{d.fornecedor.nome}</p>
                <p>{d.fornecedor.documento}</p>
                <p>{d.fornecedor.endereco}</p>
                <a href={`mailto:${d.fornecedor.contato}`} className={LINK}>
                  {d.fornecedor.contato}
                </a>
              </section>
            )}
          </>
        )}
      </EstadoConsulta>
      <LinksLegais />
    </main>
  );
}
