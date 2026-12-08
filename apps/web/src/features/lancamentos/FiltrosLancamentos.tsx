import type { TipoLancamento } from '@extrato/shared';
import { useId } from 'react';
import { textos } from '../../lib/textos';
import { useCategorias, useMeios, useResponsaveis } from '../cadastros/api';
import { CLASSE_SELECT } from '../cadastros/ListaCadastro';
import type { FiltroLancamentos } from './api';

const T = textos.lista;
const TIPOS: TipoLancamento[] = ['DESPESA', 'RECEITA', 'ESTORNO', 'APORTE_RESERVA'];

type Parcial = Omit<FiltroLancamentos, 'competencia'>;

function Seletor({
  rotulo,
  value,
  onChange,
  children,
}: {
  rotulo: string;
  value: string;
  onChange(v: string): void;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {rotulo}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={CLASSE_SELECT}>
        {children}
      </select>
    </div>
  );
}

const num = (v: string) => (v === '' ? undefined : Number(v));

/** Painel de filtros de S-06; seletores com inativos (RN-CAD-05). */
export function FiltrosLancamentos({
  filtro,
  onMudar,
}: {
  filtro: FiltroLancamentos;
  onMudar(p: Parcial): void;
}) {
  const meios = useMeios(true).data?.itens ?? [];
  const responsaveis = useResponsaveis(true).data?.itens ?? [];
  const categorias = useCategorias(true).data?.itens ?? [];
  const categoria = filtro.semCategoria
    ? 'sem'
    : filtro.categoriaId === undefined
      ? ''
      : String(filtro.categoriaId);
  const conferido = filtro.conferido === undefined ? '' : String(filtro.conferido);

  return (
    <div className="grid grid-cols-1 gap-3 rounded-md border border-slate-300 p-3 sm:grid-cols-2 dark:border-slate-700">
      <Seletor
        rotulo={T.meio}
        value={filtro.meioId === undefined ? '' : String(filtro.meioId)}
        onChange={(v) => onMudar({ meioId: num(v) })}
      >
        <option value="">{T.todos}</option>
        {meios.map((m) => (
          <option key={m.id} value={m.id}>
            {m.nome}
          </option>
        ))}
      </Seletor>
      <Seletor
        rotulo={T.responsavel}
        value={filtro.responsavelId === undefined ? '' : String(filtro.responsavelId)}
        onChange={(v) => onMudar({ responsavelId: num(v) })}
      >
        <option value="">{T.todos}</option>
        {responsaveis.map((r) => (
          <option key={r.id} value={r.id}>
            {r.nome}
          </option>
        ))}
      </Seletor>
      <Seletor
        rotulo={T.categoria}
        value={categoria}
        onChange={(v) =>
          onMudar(
            v === 'sem'
              ? { semCategoria: true, categoriaId: undefined }
              : { semCategoria: undefined, categoriaId: num(v) },
          )
        }
      >
        <option value="">{T.todas}</option>
        <option value="sem">{T.semCategoria}</option>
        {categorias.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </Seletor>
      <Seletor
        rotulo={T.tipo}
        value={filtro.tipo ?? ''}
        onChange={(v) => onMudar({ tipo: v === '' ? undefined : (v as TipoLancamento) })}
      >
        <option value="">{T.todos}</option>
        {TIPOS.map((t) => (
          <option key={t} value={t}>
            {textos.lancamento.tipos[t]}
          </option>
        ))}
      </Seletor>
      <Seletor
        rotulo={T.situacao}
        value={conferido}
        onChange={(v) => onMudar({ conferido: v === '' ? undefined : v === 'true' })}
      >
        <option value="">{T.todos}</option>
        <option value="true">{T.conferido}</option>
        <option value="false">{T.naoConferido}</option>
      </Seletor>
    </div>
  );
}
