import type { TextoLegalDto } from '@extrato/shared';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { ErroApi } from '../../lib/api';
import { textos } from '../../lib/textos';
import { useApi } from '../auth/ProvedorSessao';

/** `**negrito**` vira `<strong>`; o resto é texto puro (nada de HTML do arquivo). */
const comNegrito = (linha: string): ReactNode[] =>
  // biome-ignore lint/suspicious/noArrayIndexKey: texto fixo, sem reordenação
  linha.split('**').map((t, i) => (i % 2 ? <strong key={i}>{t}</strong> : t));

/** O recorte de Markdown que `docs/legal` usa: títulos `#` e `##`, listas `-` e parágrafos. */
function Bloco({ texto }: { texto: string }) {
  if (texto.startsWith('# ')) return <h1>{texto.slice(2)}</h1>;
  if (texto.startsWith('## ')) return <h2 className="text-xl font-bold">{texto.slice(3)}</h2>;
  if (texto.startsWith('- ')) {
    return (
      <ul className="flex list-disc flex-col gap-1 pl-5">
        {texto.split('\n').map((l) => (
          <li key={l}>{comNegrito(l.replace(/^- /, ''))}</li>
        ))}
      </ul>
    );
  }
  return <p>{comNegrito(texto)}</p>;
}

export function PaginaTextoLegal({ tipo }: { tipo: 'termos' | 'privacidade' }) {
  const api = useApi();
  const consulta = useQuery({
    queryKey: ['texto-legal', tipo],
    queryFn: () => api.requisitar<TextoLegalDto>(`/${tipo}`, { autenticado: false }),
    retry: false,
  });
  const ausente = consulta.error instanceof ErroApi && consulta.error.status === 404;
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-4 bg-fundo p-4 pb-12">
      <Link to="/" className={LINK}>
        {textos.cadastro.voltarAoApp}
      </Link>
      {!consulta.data && <h1>{textos.cadastro[tipo]}</h1>}
      {ausente ? (
        <Aviso tom="info">{textos.cadastro.textoAusente}</Aviso>
      ) : (
        <EstadoConsulta consulta={consulta} vazio={{ mensagem: textos.cadastro.textoAusente }}>
          {consulta.data?.texto
            .trim()
            .split(/\n{2,}/)
            .map((b) => (
              <Bloco key={b} texto={b} />
            ))}
        </EstadoConsulta>
      )}
    </main>
  );
}
