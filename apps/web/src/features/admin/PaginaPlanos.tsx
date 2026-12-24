import { type FuncionalidadeDto, formatarBRL, type PlanoDto } from '@extrato/shared';
import { useState } from 'react';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { BOTAO_SECUNDARIO, SUPERFICIE } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { textos } from '../../lib/textos';
import { usePlanos } from './api';
import { DialogoPlano } from './DialogoPlano';

const T = textos.adminPlanos;

const foraDoPlano = (p: PlanoDto) =>
  (Object.keys(textos.funcionalidades) as FuncionalidadeDto[])
    .filter((f) => p.funcionalidades[f] === false)
    .map((f) => textos.funcionalidades[f])
    .join(', ');

/** D2 (ADR-18): catálogo de planos; o admin ajusta limites sem deploy. */
export function PaginaPlanos() {
  const consulta = usePlanos();
  const [editando, setEditando] = useState<string | null>(null);
  return (
    <section className="flex flex-col gap-4">
      <CabecalhoSubpagina titulo={T.catalogo} voltarPara="/mais/admin" rotuloVoltar={textos.admin.titulo} />
      <p className="text-sm text-texto-2">{T.ajuda}</p>
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: textos.estado.vazio }}>
        <ul className="flex flex-col gap-3">
          {consulta.data?.itens.map((p) => (
            <li key={p.id} className={`${SUPERFICIE} flex flex-col gap-2 p-3`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {p.nome}
                    {p.padrao ? ` · ${T.padrao}` : ''}
                    {p.ativo ? '' : ' · inativo'}
                  </p>
                  <p className="text-sm text-texto-2">
                    {Object.keys(p.limites).length === 0
                      ? textos.plano.semLimite
                      : Object.entries(p.limites)
                          .map(
                            ([r, v]) =>
                              `${textos.plano.recursos[r as keyof typeof textos.plano.recursos]}: ${v}`,
                          )
                          .join(' · ')}
                  </p>
                  {p.precoMensalCentavos !== null && (
                    <p className="text-sm text-texto-2">
                      {T.precoResumo(formatarBRL(p.precoMensalCentavos))}
                    </p>
                  )}
                  {foraDoPlano(p) !== '' && (
                    <p className="text-sm text-texto-2">{T.naoInclui(foraDoPlano(p))}</p>
                  )}
                </div>
                <button
                  type="button"
                  className={BOTAO_SECUNDARIO}
                  aria-label={T.editar(p.nome)}
                  onClick={() => setEditando(p.id)}
                >
                  Editar
                </button>
              </div>
              {editando === p.id && <DialogoPlano plano={p} onFechar={() => setEditando(null)} />}
            </li>
          ))}
        </ul>
      </EstadoConsulta>
    </section>
  );
}
