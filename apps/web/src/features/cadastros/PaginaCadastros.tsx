import { type KeyboardEvent, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { textos } from '../../lib/textos';
import { useCategorias, useMeios, useResponsaveis, useVeiculos } from './api';
import { FormCategoria } from './FormCategoria';
import { FormMeio } from './FormMeio';
import { FormResponsavel } from './FormResponsavel';
import { FormVeiculo } from './FormVeiculo';
import { ListaCadastro } from './ListaCadastro';

const ABAS = ['meios', 'responsaveis', 'categorias', 'veiculos'] as const;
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
            ? textos.cadastros.fechaVence(m.diaFechamento, m.diaVencimento)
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

function Veiculos() {
  const consulta = useVeiculos(true);
  return (
    <ListaCadastro
      recurso="veiculos"
      consulta={consulta}
      vazio={textos.cadastros.vazio.veiculos}
      resumo={(v) => textos.cadastros.combustiveis[v.combustivelPadrao]}
      Formulario={FormVeiculo}
    />
  );
}

export function PaginaCadastros() {
  const [params] = useSearchParams();
  const inicial = ABAS.find((a) => a === params.get('aba')) ?? 'meios';
  const [aba, setAba] = useState<Aba>(inicial);
  function teclado(e: KeyboardEvent<HTMLDivElement>) {
    const passo = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (passo === 0) return;
    e.preventDefault();
    const proxima = ABAS[(ABAS.indexOf(aba) + passo + ABAS.length) % ABAS.length] as Aba;
    setAba(proxima);
    document.getElementById(`aba-${proxima}`)?.focus();
  }

  return (
    <section className="flex flex-col gap-4">
      <h1>{textos.cadastros.titulo}</h1>
      <div
        role="tablist"
        aria-label={textos.cadastros.titulo}
        className="flex gap-1 overflow-x-auto"
        onKeyDown={teclado}
      >
        {ABAS.map((a) => (
          <button
            key={a}
            type="button"
            role="tab"
            id={`aba-${a}`}
            aria-selected={aba === a}
            tabIndex={aba === a ? 0 : -1}
            aria-controls="painel-cadastros"
            className={`min-h-11 shrink-0 rounded-full px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 ${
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
        {aba === 'veiculos' && <Veiculos />}
      </div>
    </section>
  );
}
