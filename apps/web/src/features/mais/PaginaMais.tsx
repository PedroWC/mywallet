import { Link } from 'react-router-dom';
import { SUPERFICIE } from '../../components/classes';
import { Icone, type NomeIcone } from '../../components/Icone';
import { textos } from '../../lib/textos';
import { useSessao } from '../auth/ProvedorSessao';

interface Item {
  para: string;
  icone: NomeIcone;
  rotulo: string;
}

function Grupo({ titulo, itens }: { titulo: string; itens: Item[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-1 text-xl font-bold">{titulo}</h2>
      <ul className={`${SUPERFICIE} divide-y divide-linha`}>
        {itens.map((i) => (
          <li key={i.para}>
            <Link to={i.para} className="flex min-h-14 items-center gap-3 rounded-xl px-4 py-2">
              <span className="flex size-9 items-center justify-center rounded-full bg-fundo text-link">
                <Icone nome={i.icone} />
              </span>
              <span className="flex-1 font-medium">{i.rotulo}</span>
              <Icone nome="chevron" className="size-4 text-texto-2" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PaginaMais() {
  const sessao = useSessao();
  const admin = sessao.status === 'autenticado' && sessao.usuario.papel === 'ADMIN';
  const conta: Item[] = [
    { para: '/mais/cadastros', icone: 'cadastros', rotulo: textos.cadastros.titulo },
    { para: '/mais/plano', icone: 'pessoas', rotulo: textos.plano.titulo },
    { para: '/mais/configuracoes', icone: 'config', rotulo: textos.paginas.configuracoes },
  ];
  return (
    <section className="flex flex-col gap-5">
      <h1>{textos.paginas.mais}</h1>
      <Grupo
        titulo="Dia a dia"
        itens={[
          { para: '/lancamentos/pendentes', icone: 'pendente', rotulo: textos.pendentes.titulo },
          { para: '/mais/fixos', icone: 'repetir', rotulo: textos.fixos.titulo },
          { para: '/mais/parcelas', icone: 'parcelas', rotulo: textos.parcelas.titulo },
          { para: '/mais/a-receber', icone: 'pessoas', rotulo: textos.aReceber.titulo },
        ]}
      />
      <Grupo
        titulo="Planejamento"
        itens={[
          { para: '/mais/reserva', icone: 'reserva', rotulo: textos.reserva.titulo },
          { para: '/mais/anual', icone: 'anual', rotulo: textos.anual.titulo },
          { para: '/mais/veiculo', icone: 'parcelas', rotulo: textos.veiculo.titulo },
          { para: '/mais/etiquetas', icone: 'pendente', rotulo: textos.etiquetas.titulo },
        ]}
      />
      <Grupo titulo="Conta" itens={conta} />
      {admin && (
        <Grupo
          titulo="Administração"
          itens={[{ para: '/mais/admin', icone: 'admin', rotulo: textos.paginas.admin }]}
        />
      )}
    </section>
  );
}
