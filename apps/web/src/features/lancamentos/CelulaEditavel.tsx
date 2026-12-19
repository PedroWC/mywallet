import { useEffect, useId, useRef, useState } from 'react';
import { CLASSE_CAMPO } from '../../components/classes';
import { textos } from '../../lib/textos';

const T = textos.lista.tabela;

export interface OpcaoCelula {
  valor: string;
  rotulo: string;
}

export interface CelulaEditavelProps {
  /** Nome da coluna, para o rótulo acessível: "Editar valor de Mercado". */
  campo: string;
  descricao: string;
  /** Texto à vista quando não está editando. */
  exibicao: React.ReactNode;
  /** Valor inicial do editor, em texto. */
  inicial: string;
  tipo: 'texto' | 'valor' | 'data' | 'selecao';
  opcoes?: OpcaoCelula[];
  /** `false`: só leitura (fatura fechada ou campo que exige o formulário). */
  editavel: boolean;
  /** Devolve a mensagem de erro, ou `null` quando salvou. */
  onSalvar(texto: string): Promise<string | null>;
  alinharADireita?: boolean;
  /** Para a navegação por setas entre linhas: identifica coluna e linha. */
  coluna: string;
  linha: number;
}

/**
 * 9b: célula que edita no lugar (CA-04..CA-07, CA-09). `Enter` ou clique abre; `Enter` salva,
 * `Esc` cancela sem enviar, valor inválido mantém o campo aberto com a mensagem ligada a ele.
 * Uma falha de gravação fica na célula; as outras edições seguem salvas.
 */
export function CelulaEditavel({
  campo,
  descricao,
  exibicao,
  inicial,
  tipo,
  opcoes,
  editavel,
  onSalvar,
  alinharADireita,
  coluna,
  linha,
}: CelulaEditavelProps) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const campoRef = useRef<HTMLInputElement & HTMLSelectElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const devolverFoco = useRef(false);
  const idErro = useId();
  const emVoo = useRef(false);

  useEffect(() => {
    if (editando) campoRef.current?.focus();
  }, [editando]);

  useEffect(() => {
    if (!editando && devolverFoco.current) {
      devolverFoco.current = false;
      botao.current?.focus();
    }
  }, [editando]);

  function abrir() {
    setTexto(inicial);
    setEditando(true);
  }

  function cancelar(devolver = true) {
    setErro(null);
    devolverFoco.current = devolver;
    setEditando(false);
  }

  async function salvar(refocar = false) {
    if (emVoo.current) return;
    if (texto === inicial) return cancelar(refocar);
    emVoo.current = true;
    setSalvando(true);
    const mensagem = await onSalvar(texto);
    emVoo.current = false;
    setSalvando(false);
    if (mensagem === null) {
      setErro(null);
      devolverFoco.current = refocar;
      setEditando(false);
    } else {
      setErro(mensagem);
      if (refocar) campoRef.current?.focus();
    }
  }

  function aoTeclar(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelar();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void salvar(true);
    }
  }

  /** Setas ↑/↓ levam o foco à mesma coluna na linha vizinha (CA-09). */
  function aoTeclarLeitura(e: React.KeyboardEvent) {
    const passo = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (passo === 0) return;
    const alvo = document.querySelector<HTMLElement>(
      `[data-celula="${coluna}"][data-linha="${linha + passo}"]`,
    );
    if (alvo) {
      e.preventDefault();
      alvo.focus();
    }
  }

  if (!editavel) {
    return <span className={alinharADireita ? 'block text-right' : undefined}>{exibicao}</span>;
  }

  if (!editando) {
    return (
      <div className="flex flex-col">
        <button
          ref={botao}
          type="button"
          data-celula={coluna}
          data-linha={linha}
          aria-describedby={erro ? idErro : undefined}
          onClick={abrir}
          onKeyDown={aoTeclarLeitura}
          className={`min-h-11 w-full rounded-md px-1 text-left hover:bg-fundo ${alinharADireita ? 'text-right' : ''}`}
        >
          {exibicao}
          {/* Nome acessível = texto visível + contexto (WCAG 2.5.3). */}
          <span className="sr-only">, {T.editar(campo, descricao)}</span>
        </button>
        {erro && (
          <p id={idErro} role="alert" className="text-sm text-perigo">
            {erro}
          </p>
        )}
      </div>
    );
  }

  const comum = {
    ref: campoRef,
    'aria-label': `${campo} de ${descricao}`,
    'aria-invalid': erro ? true : undefined,
    'aria-describedby': erro ? idErro : undefined,
    disabled: salvando,
    onKeyDown: aoTeclar,
    className: `${CLASSE_CAMPO} w-full ${alinharADireita ? 'text-right' : ''}`,
  };

  return (
    <div className="flex flex-col gap-1">
      {tipo === 'selecao' ? (
        <select
          {...comum}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={() => void salvar()}
        >
          {opcoes?.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </select>
      ) : (
        <input
          {...comum}
          type={tipo === 'data' ? 'date' : 'text'}
          inputMode={tipo === 'valor' ? 'decimal' : undefined}
          autoComplete="off"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={() => void salvar()}
        />
      )}
      {salvando && <p className="text-sm text-texto-2">{T.salvando}</p>}
      {erro && (
        <p id={idErro} role="alert" className="text-sm text-perigo">
          {erro}
        </p>
      )}
    </div>
  );
}
