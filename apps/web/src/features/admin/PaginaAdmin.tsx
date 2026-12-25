import type { Permissao } from '@extrato/shared';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import type { NomeIcone } from '../../components/Icone';
import { GrupoDeLista, LinhaDeLista } from '../../components/LinhaDeLista';
import { textos } from '../../lib/textos';
import { PainelOperacional } from './PainelOperacional';
import { usePermissoes } from './permissoes';

const AREAS: readonly { para: string; icone: NomeIcone; titulo: string; permissao: Permissao }[] = [
  { para: 'usuarios', icone: 'pessoas', titulo: textos.admin.usuarios, permissao: 'CONTAS_VER' },
  { para: 'metricas', icone: 'anual', titulo: textos.adminMetricas.titulo, permissao: 'METRICAS_VER' },
  { para: 'planos', icone: 'carteira', titulo: textos.adminPlanos.titulo, permissao: 'SISTEMA' },
  { para: 'cobranca', icone: 'cartao', titulo: textos.adminCobranca.titulo, permissao: 'COBRANCAS_VER' },
  { para: 'cadastro', icone: 'cadeado', titulo: textos.adminCadastro.titulo, permissao: 'SISTEMA' },
  { para: 'convites', icone: 'ingresso', titulo: textos.admin.convites, permissao: 'SISTEMA' },
  { para: 'auditoria', icone: 'recibo', titulo: textos.admin.auditoria, permissao: 'SISTEMA' },
];

/** S-22: cada papel vê só as áreas que pode usar (RN-PAP-01). */
export function PaginaAdmin() {
  const { pode } = usePermissoes();
  return (
    <section className="flex flex-col gap-4">
      <CabecalhoSubpagina
        titulo={textos.admin.titulo}
        voltarPara="/mais"
        rotuloVoltar={textos.paginas.mais}
      />
      {pode('SISTEMA') && <PainelOperacional />}
      <GrupoDeLista>
        {AREAS.filter((a) => pode(a.permissao)).map((a) => (
          <LinhaDeLista key={a.para} para={`/mais/admin/${a.para}`} icone={a.icone} titulo={a.titulo} />
        ))}
      </GrupoDeLista>
    </section>
  );
}
