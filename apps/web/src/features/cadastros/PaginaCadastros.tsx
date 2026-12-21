import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import type { NomeIcone } from '../../components/Icone';
import { Segmentado } from '../../components/Segmentado';
import { textos } from '../../lib/textos';
import { useCategorias, useMeios, useResponsaveis, useVeiculos } from './api';
import { FormCategoria } from './FormCategoria';
import { FormMeio } from './FormMeio';
import { FormResponsavel } from './FormResponsavel';
import { FormVeiculo } from './FormVeiculo';
import { ListaCadastro } from './ListaCadastro';

const ABAS = ['meios', 'responsaveis', 'categorias', 'veiculos'] as const;
type Aba = (typeof ABAS)[number];

const ICONE_DA_ABA: Record<Aba, NomeIcone> = {
  meios: 'cartao',
  responsaveis: 'pessoas',
  categorias: 'etiqueta',
  veiculos: 'carro',
};

const ICONE_DO_MEIO: Record<string, NomeIcone> = {
  CREDITO: 'cartao',
  DEBITO: 'banco',
  PIX: 'raio',
  DINHEIRO: 'moedas',
  OUTRO: 'carteira',
};

const T = textos.cadastros;

function Meios() {
  const consulta = useMeios(true);
  return (
    <ListaCadastro
      recurso="meios-pagamento"
      consulta={consulta}
      vazio={T.vazio.meios}
      resumo={(m) =>
        [
          T.tipos[m.tipo],
          m.tipo === 'CREDITO' && m.diaFechamento && m.diaVencimento
            ? T.fechaVence(m.diaFechamento, m.diaVencimento)
            : null,
        ]
          .filter(Boolean)
          .join(' · ')
      }
      icone={(m) => ICONE_DO_MEIO[m.tipo] ?? 'carteira'}
      agrupar={{
        rotulo: (m) => (m.tipo === 'CREDITO' ? T.gruposDeMeio.credito : T.gruposDeMeio.outros),
        ordem: [T.gruposDeMeio.credito, T.gruposDeMeio.outros],
      }}
      rotuloNovo={T.rotuloNovo.meios}
      tituloNovo={T.rotuloNovo.meios}
      tituloEditar={T.tituloEditar.meios}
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
      vazio={T.vazio.responsaveis}
      rotuloNovo={T.rotuloNovo.responsaveis}
      tituloNovo={T.rotuloNovo.responsaveis}
      tituloEditar={T.tituloEditar.responsaveis}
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
      vazio={T.vazio.categorias}
      icone={() => 'etiqueta'}
      rotuloNovo={T.rotuloNovo.categorias}
      tituloNovo={T.rotuloNovo.categorias}
      tituloEditar={T.tituloEditar.categorias}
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
      vazio={T.vazio.veiculos}
      resumo={(v) => T.combustiveis[v.combustivelPadrao]}
      icone={() => 'carro'}
      rotuloNovo={T.rotuloNovo.veiculos}
      tituloNovo={T.rotuloNovo.veiculos}
      tituloEditar={T.tituloEditar.veiculos}
      Formulario={FormVeiculo}
    />
  );
}

export function PaginaCadastros() {
  const [params] = useSearchParams();
  const inicial = ABAS.find((a) => a === params.get('aba')) ?? 'meios';
  const [aba, setAba] = useState<Aba>(inicial);
  return (
    <section className="flex flex-col gap-4">
      <CabecalhoSubpagina titulo={T.titulo} voltarPara="/mais" rotuloVoltar={textos.paginas.mais} />
      <Segmentado
        rotulo={T.titulo}
        opcoes={ABAS.map((a) => ({ id: a, rotulo: T.abas[a], icone: ICONE_DA_ABA[a] }))}
        valor={aba}
        onChange={(id) => setAba(id as Aba)}
        idPainel="painel-cadastros"
      />
      <div role="tabpanel" id="painel-cadastros" aria-label={T.abas[aba]} className="min-w-0">
        {aba === 'meios' && <Meios />}
        {aba === 'responsaveis' && <Responsaveis />}
        {aba === 'categorias' && <Categorias />}
        {aba === 'veiculos' && <Veiculos />}
      </div>
    </section>
  );
}
