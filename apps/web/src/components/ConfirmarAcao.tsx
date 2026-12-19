import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { mensagemDoErro } from '../lib/erros';
import { Aviso } from './Aviso';
import { BOTAO_PERIGO, BOTAO_SECUNDARIO } from './classes';

/** `onConfirmar` devolve isto para pedir um segundo passo (ex.: lançamento conferido, RN-LAN). */
export interface SegundoPasso {
  segundoPasso: { texto: string; rotuloConfirmar: string };
}

export interface ConfirmarAcaoProps {
  texto: string;
  rotuloConfirmar: string;
  rotuloCancelar: string;
  /** Consequência da ação, em texto, abaixo da pergunta. */
  impacto?: string | undefined;
  /** `segundoPasso` é `true` na segunda tentativa. Falha lançada vira erro inline e a tela segue aberta. */
  onConfirmar(segundoPasso: boolean): Promise<SegundoPasso | undefined>;
  onCancelar(): void;
}

/**
 * C-03: confirmação inline de ação destrutiva, no mesmo molde em toda tela: foco inicial no
 * cancelar (o seguro), `Escape` cancela, botão ocupado enquanto envia, erro ligado à região.
 */
export function ConfirmarAcao({
  texto,
  rotuloConfirmar,
  rotuloCancelar,
  impacto,
  onConfirmar,
  onCancelar,
}: ConfirmarAcaoProps) {
  const [segundo, setSegundo] = useState<SegundoPasso['segundoPasso'] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const cancelar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelar.current?.focus();
  }, []);

  async function confirmar() {
    if (enviando) return;
    setErro(null);
    setEnviando(true);
    try {
      const r = await onConfirmar(segundo !== null);
      if (r) setSegundo(r.segundoPasso);
    } catch (e) {
      setErro(mensagemDoErro(e));
    } finally {
      setEnviando(false);
    }
  }

  function aoTeclar(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onCancelar();
    }
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: só captura o Escape dos botões internos.
    <div role="group" aria-label={texto} onKeyDown={aoTeclar} className="flex flex-col gap-2 py-2">
      <p>{texto}</p>
      {impacto && <p className="text-sm text-texto-2">{impacto}</p>}
      {segundo && <Aviso tom="info">{segundo.texto}</Aviso>}
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      <div className="flex gap-2">
        <button
          type="button"
          className={BOTAO_PERIGO}
          aria-busy={enviando || undefined}
          disabled={enviando}
          onClick={() => void confirmar()}
        >
          {segundo ? segundo.rotuloConfirmar : rotuloConfirmar}
        </button>
        <button ref={cancelar} type="button" className={BOTAO_SECUNDARIO} onClick={onCancelar}>
          {rotuloCancelar}
        </button>
      </div>
    </div>
  );
}
