import { useState } from 'react';
import { textos } from '../../lib/textos';
import { useCategorias, useMeios, useResponsaveis } from './api';
import { FormCategoria } from './FormCategoria';
import { FormMeio } from './FormMeio';
import { FormResponsavel } from './FormResponsavel';
import { ListaCadastro } from './ListaCadastro';

const ABAS = ['meios', 'responsaveis', 'categorias'] as const;
type Aba = (typeof ABAS)[number];

function Meios() {
  const consulta = useMeios(true);
  return (
    <ListaCadastro
      recurso="meios-pagamento"
      consulta={consulta}
      vazio={textos.cadastros.vazio.meios}
      resumo={(m) =>
        [
          textos.cadastros.tipos[m.tipo],
          m.tipo === 'CREDITO' && m.diaFechamento && m.diaVencimento
            ? `fecha dia ${m.diaFechamento}, vence dia ${m.diaVencimento}`
            : null,
        ]
          .filter(Boolean)
          .join(' · ')
      }
      Formulario={FormMeio}
    />
  );
}

function Responsaveis() {
  const consulta = useResponsaveis(true);
  return (
    <ListaCadastro
      recurso="responsaveis"
      consulta={consulta}
      vazio={textos.cadastros.vazio.responsaveis}
      Formulario={FormResponsavel}
    />
  );
}

function Categorias() {
  const consulta = useCategorias(true);
  return (
    <ListaCadastro
      recurso="categorias"
      consulta={consulta}
      vazio={textos.cadastros.vazio.categorias}
      Formulario={FormCategoria}
    />
  );
}

export function PaginaCadastros() {
  const [aba, setAba] = useState<Aba>('meios');
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{textos.cadastros.titulo}</h1>
      <div role="tablist" className="flex gap-1 overflow-x-auto">
        {ABAS.map((a) => (
          <button
            key={a}
            type="button"
            role="tab"
            id={`aba-${a}`}
            aria-selected={aba === a}
            aria-controls="painel-cadastros"
            className={`min-h-11 shrink-0 rounded-md px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
              aba === a ? 'font-semibold underline underline-offset-4' : ''
            }`}
            onClick={() => setAba(a)}
          >
            {textos.cadastros.abas[a]}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="painel-cadastros" aria-labelledby={`aba-${aba}`}>
        {aba === 'meios' && <Meios />}
        {aba === 'responsaveis' && <Responsaveis />}
        {aba === 'categorias' && <Categorias />}
      </div>
    </section>
  );
}
