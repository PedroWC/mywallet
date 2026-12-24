import type { PainelAdminDto } from '@extrato/shared';
import { useState } from 'react';
import { BOTAO_SECUNDARIO, SUPERFICIE } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Icone } from '../../components/Icone';
import { formatarData } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { usePainelAdmin } from './api';

const T = textos.admin.painel;

function Indicador({ rotulo, valor, detalhe }: { rotulo: string; valor: number | string; detalhe?: string }) {
  return (
    <div className={`${SUPERFICIE} flex flex-col gap-1 p-3`}>
      <dt className="text-sm text-texto-2">{rotulo}</dt>
      <dd className="font-mono text-2xl font-semibold tabular-nums">{valor}</dd>
      {detalhe && <dd className="text-xs text-texto-2">{detalhe}</dd>}
    </div>
  );
}

/** Linha do tempo (opção C): cada dia é um botão; o dia escolhido filtra os grupos de erro. */
function LinhaDoTempo({
  erros,
  dia,
  onEscolher,
}: {
  erros: PainelAdminDto['erros'];
  dia: string | null;
  onEscolher(d: string | null): void;
}) {
  const maior = Math.max(1, ...erros.map((e) => e.total));
  return (
    <section aria-labelledby="linha-do-tempo" className="flex flex-col gap-2">
      <h2 id="linha-do-tempo" className="text-xl font-bold">
        {T.linhaDoTempo}
      </h2>
      <ul className={`${SUPERFICIE} flex items-end gap-1 overflow-x-auto p-3`} style={{ minHeight: 96 }}>
        {erros.map((e) => {
          const ativo = e.dia === dia;
          return (
            <li key={e.dia} className="flex flex-1 flex-col items-center">
              <button
                type="button"
                aria-pressed={ativo}
                aria-label={T.dia(formatarData(e.dia), e.total)}
                onClick={() => onEscolher(ativo ? null : e.dia)}
                className="flex min-h-11 min-w-3 flex-col items-center justify-end"
              >
                <span
                  aria-hidden="true"
                  className={`w-2 rounded-t ${e.total === 0 ? 'h-0.5 bg-linha' : 'bg-marca'} ${ativo ? 'outline outline-2 outline-offset-1 outline-texto' : ''}`}
                  style={e.total === 0 ? undefined : { height: `${Math.max(6, (e.total / maior) * 56)}px` }}
                />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** 9c: pontos de atenção (B), indicadores (A) e linha do tempo com filtro por dia (C). Só agregados (D-04). */
export function PainelOperacional() {
  const [dia, setDia] = useState<string | null>(null);
  const consulta = usePainelAdmin(dia);
  const p = consulta.data;
  return (
    <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.semErros }}>
      {p && (
        <div className="flex flex-col gap-5">
          <section aria-labelledby="atencao" className={`${SUPERFICIE} flex flex-col gap-2 p-4`}>
            <h2 id="atencao" className="flex items-center gap-2 text-xl font-bold">
              <Icone nome={p.atencao.length ? 'pendente' : 'check'} className="size-5" />
              {p.atencao.length ? T.atencaoTitulo(p.atencao.length) : T.tudoCerto}
            </h2>
            {p.atencao.length > 0 && (
              <ul className="flex flex-col gap-1">
                {p.atencao.map((a) => (
                  <li key={a.codigo}>{T.atencao[a.codigo](a.quantidade)}</li>
                ))}
              </ul>
            )}
          </section>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Indicador rotulo={T.usuariosAtivos} valor={p.usuarios.ativos} />
            <Indicador rotulo={T.administradores} valor={p.usuarios.administradores} />
            <Indicador rotulo={T.bloqueados} valor={p.usuarios.bloqueados} />
            <Indicador rotulo={T.convitesPendentes} valor={p.convites.pendentes} />
            <Indicador
              rotulo={T.importacoes30}
              valor={p.importacoes.reduce((s, d) => s + d.concluidas + d.falhas, 0)}
              detalhe={T.importacoesDetalhe(
                p.importacoes.reduce((s, d) => s + d.concluidas, 0),
                p.importacoes.reduce((s, d) => s + d.falhas, 0),
              )}
            />
          </dl>
          <LinhaDoTempo erros={p.erros} dia={dia} onEscolher={setDia} />
          <section aria-labelledby="grupos-de-erro" className="flex flex-col gap-2">
            <h2 id="grupos-de-erro" className="text-xl font-bold">
              {T.grupos}
            </h2>
            {dia && (
              <p className="flex flex-wrap items-center gap-2 text-sm">
                {T.filtrandoDia(formatarData(dia))}
                <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setDia(null)}>
                  {T.limparDia}
                </button>
              </p>
            )}
            {p.grupos.length === 0 ? (
              <p className="p-4 text-center text-texto-2">{T.semErros}</p>
            ) : (
              <ul className={`${SUPERFICIE} divide-y divide-linha`}>
                {p.grupos.map((g) => (
                  <li key={`${g.origem}|${g.rota}|${g.mensagem}`} className="flex flex-col gap-0.5 px-4 py-3">
                    <p className="font-medium">
                      <span className="font-mono tabular-nums">{T.vezes(g.total)}</span> {g.mensagem}
                    </p>
                    <p className="text-sm text-texto-2">
                      {g.origem}
                      {g.rota ? ` · ${g.rota}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <p className="text-sm text-texto-2">{T.backupNota}</p>
        </div>
      )}
    </EstadoConsulta>
  );
}
