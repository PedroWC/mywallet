import { textos } from '../../lib/textos';

// Placeholders; as páginas reais chegam na Task 11.
export const PaginaEntrar = () => <h1 className="text-xl font-semibold">{textos.paginas.entrar}</h1>;
export const PaginaEsqueciSenha = () => (
  <h1 className="text-xl font-semibold">{textos.paginas.esqueciSenha}</h1>
);
export const PaginaRedefinirSenha = () => (
  <h1 className="text-xl font-semibold">{textos.paginas.redefinirSenha}</h1>
);
export const PaginaConvite = () => <h1 className="text-xl font-semibold">{textos.paginas.convite}</h1>;
