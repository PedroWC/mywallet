import { useCallback, useEffect, useRef, useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { BOTAO_SECUNDARIO } from '../../components/classes';
import { textos } from '../../lib/textos';

interface HCaptcha {
  render(
    el: HTMLElement,
    o: {
      sitekey: string;
      theme: 'light' | 'dark';
      callback(token: string): void;
      'expired-callback'(): void;
      'error-callback'(): void;
    },
  ): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    hcaptcha?: HCaptcha | undefined;
  }
}

const ENDERECO = 'https://js.hcaptcha.com/1/api.js?render=explicit&hl=pt-BR';
let carregando: Promise<HCaptcha> | null = null;

/** O script do hCaptcha só é baixado aqui, nas telas públicas de cadastro (nunca no app logado). */
function carregarHCaptcha(): Promise<HCaptcha> {
  if (window.hcaptcha) return Promise.resolve(window.hcaptcha);
  carregando ??= new Promise<HCaptcha>((resolver, recusar) => {
    const s = document.createElement('script');
    const falhar = () => {
      s.remove();
      carregando = null;
      recusar(new Error('hCaptcha indisponível'));
    };
    s.src = ENDERECO;
    s.async = true;
    s.onload = () => (window.hcaptcha ? resolver(window.hcaptcha) : falhar());
    s.onerror = falhar;
    document.head.append(s);
  });
  return carregando;
}

const temaEscuro = () => {
  const forcado = document.documentElement.getAttribute('data-tema');
  return forcado ? forcado === 'escuro' : window.matchMedia('(prefers-color-scheme: dark)').matches;
};

/** `rodada` muda quando o token foi gasto (vale uma vez só): o desafio recomeça. */
export function Captcha({
  chave,
  rodada,
  onToken,
  erro,
}: {
  chave: string;
  rodada: number;
  onToken(token: string | null): void;
  erro?: string | undefined;
}) {
  const alvo = useRef<HTMLDivElement>(null);
  const widget = useRef<{ api: HCaptcha; id: string } | null>(null);
  const [falhou, setFalhou] = useState(false);
  const receber = useRef(onToken);
  receber.current = onToken;

  const montar = useCallback(() => {
    let ativo = true;
    setFalhou(false);
    carregarHCaptcha()
      .then((api) => {
        if (!ativo || !alvo.current) return;
        const id = api.render(alvo.current, {
          sitekey: chave,
          theme: temaEscuro() ? 'dark' : 'light',
          callback: (t) => receber.current(t),
          'expired-callback': () => receber.current(null),
          'error-callback': () => receber.current(null),
        });
        widget.current = { api, id };
      })
      .catch(() => {
        if (ativo) setFalhou(true);
      });
    return () => {
      ativo = false;
      widget.current?.api.remove(widget.current.id);
      widget.current = null;
    };
  }, [chave]);

  const desmontar = useRef<(() => void) | null>(null);
  useEffect(() => {
    desmontar.current = montar();
    return () => desmontar.current?.();
  }, [montar]);

  useEffect(() => {
    if (rodada > 0) widget.current?.api.reset(widget.current.id);
  }, [rodada]);

  return (
    <div className="flex flex-col gap-1">
      <div ref={alvo} />
      {falhou && (
        <div className="flex flex-col items-start gap-2">
          <Aviso tom="erro">{textos.cadastro.captchaFalhou}</Aviso>
          <button
            type="button"
            className={BOTAO_SECUNDARIO}
            onClick={() => {
              desmontar.current = montar();
            }}
          >
            {textos.estado.tentarDeNovo}
          </button>
        </div>
      )}
      {erro && (
        <p role="alert" className="text-sm text-perigo">
          {erro}
        </p>
      )}
    </div>
  );
}
