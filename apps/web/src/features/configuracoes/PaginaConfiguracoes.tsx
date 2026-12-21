import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import type { NomeIcone } from '../../components/Icone';
import { GrupoDeLista, LinhaDeLista } from '../../components/LinhaDeLista';
import { textos } from '../../lib/textos';
import { SairDaConta } from './SairDaConta';

const T = textos.configuracoes;

const ENTRADAS: Array<{ para: string; icone: NomeIcone; rotulo: string; detalhe: string }> = [
  {
    para: '/mais/configuracoes/preferencias',
    icone: 'config',
    rotulo: T.preferencias,
    detalhe: T.preferenciasDetalhe,
  },
  {
    para: '/mais/configuracoes/meus-dados',
    icone: 'pessoa',
    rotulo: T.meusDados,
    detalhe: T.meusDadosDetalhe,
  },
  { para: '/mais/configuracoes/senha', icone: 'chave', rotulo: T.senha, detalhe: T.senhaDetalhe },
  { para: '/mais/configuracoes/sessoes', icone: 'aparelho', rotulo: T.sessoes, detalhe: T.sessoesDetalhe },
  { para: '/mais/configuracoes/agentes', icone: 'raio', rotulo: T.agentes, detalhe: T.agentesDetalhe },
  { para: '/mais/configuracoes/importar', icone: 'upload', rotulo: T.importar, detalhe: T.importarDetalhe },
];

/** S-20: índice de Configurações; cada entrada abre a sua subpágina. */
export function PaginaConfiguracoes() {
  return (
    <section className="flex flex-col gap-5">
      <CabecalhoSubpagina
        titulo={textos.paginas.configuracoes}
        voltarPara="/mais"
        rotuloVoltar={textos.paginas.mais}
      />
      <GrupoDeLista>
        {ENTRADAS.map((e) => (
          <LinhaDeLista key={e.para} para={e.para} icone={e.icone} titulo={e.rotulo} subtitulo={e.detalhe} />
        ))}
      </GrupoDeLista>
      <SairDaConta />
    </section>
  );
}
