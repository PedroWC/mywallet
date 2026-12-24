import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { GrupoDeLista, LinhaDeLista } from '../../components/LinhaDeLista';
import { textos } from '../../lib/textos';
import { PainelOperacional } from './PainelOperacional';

export function PaginaAdmin() {
  return (
    <section className="flex flex-col gap-4">
      <CabecalhoSubpagina
        titulo={textos.admin.titulo}
        voltarPara="/mais"
        rotuloVoltar={textos.paginas.mais}
      />
      <PainelOperacional />
      <GrupoDeLista>
        <LinhaDeLista para="/mais/admin/usuarios" icone="pessoas" titulo={textos.admin.usuarios} />
        <LinhaDeLista para="/mais/admin/planos" icone="carteira" titulo={textos.adminPlanos.titulo} />
        <LinhaDeLista para="/mais/admin/cobranca" icone="cartao" titulo={textos.adminCobranca.titulo} />
        <LinhaDeLista para="/mais/admin/cadastro" icone="cadeado" titulo={textos.adminCadastro.titulo} />
        <LinhaDeLista para="/mais/admin/convites" icone="ingresso" titulo={textos.admin.convites} />
        <LinhaDeLista para="/mais/admin/auditoria" icone="recibo" titulo={textos.admin.auditoria} />
      </GrupoDeLista>
    </section>
  );
}
