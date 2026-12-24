import { Link } from 'react-router-dom';
import { LINK } from '../../components/classes';
import { textos } from '../../lib/textos';

/** Abre em outra aba: quem está preenchendo o formulário não perde o que digitou. */
export function LinksLegais({ termos = true }: { termos?: boolean }) {
  return (
    <p className="flex flex-wrap gap-x-4">
      {termos && (
        <Link to="/termos" target="_blank" className={LINK}>
          {textos.cadastro.termos}
          <span className="sr-only"> {textos.cadastro.novaAba}</span>
        </Link>
      )}
      <Link to="/privacidade" target="_blank" className={LINK}>
        {textos.cadastro.privacidade}
        <span className="sr-only"> {textos.cadastro.novaAba}</span>
      </Link>
    </p>
  );
}
