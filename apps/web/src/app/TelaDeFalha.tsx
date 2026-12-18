import { useEffect, useRef } from 'react';
import { BOTAO_PRIMARIO } from '../components/classes';
import { textos } from '../lib/textos';

/**
 * Tela de falha inesperada (M-14, CA-14). Não depende de router, de QueryClient nem de sessão: precisa
 * funcionar quando o resto do app quebrou. Nunca mostra mensagem técnica nem pilha (podem trazer dado).
 */
export function TelaDeFalha({ codigo, onRecarregar }: { codigo: string | null; onRecarregar: () => void }) {
  const titulo = useRef<HTMLHeadingElement>(null);
  // Leitor de tela anuncia o alerta e o foco vai para o título, não para o corpo da página quebrada.
  useEffect(() => titulo.current?.focus(), []);
  return (
    <main className="flex min-h-screen items-center justify-center bg-fundo p-6 text-texto">
      <div role="alert" className="flex max-w-sm flex-col items-start gap-4">
        <h1 ref={titulo} tabIndex={-1} className="text-2xl font-bold">
          {textos.falha.titulo}
        </h1>
        <p className="text-base">{textos.falha.descricao}</p>
        {codigo ? <p className="select-text text-sm text-texto-2">{codigo}</p> : null}
        <button type="button" className={BOTAO_PRIMARIO} onClick={onRecarregar}>
          {textos.falha.recarregar}
        </button>
      </div>
    </main>
  );
}
