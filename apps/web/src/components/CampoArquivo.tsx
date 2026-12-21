import { useId, useState } from 'react';
import { textos } from '../lib/textos';
import { Icone } from './Icone';

/** O arquivo atende a lista de `accept` (extensões, tipos MIME ou `tipo/*`)? */
function aceita(arquivo: File, accept: string): boolean {
  const itens = accept
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (itens.length === 0) return true;
  const nome = arquivo.name.toLowerCase();
  const tipo = arquivo.type.toLowerCase();
  return itens.some((i) =>
    i.startsWith('.') ? nome.endsWith(i) : i.endsWith('/*') ? tipo.startsWith(i.slice(0, -1)) : tipo === i,
  );
}

function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1).replace('.', ',')} MB`;
}

/**
 * Escolha de arquivo com texto em português. O `<input type="file">` fica no DOM (acessível, recebe
 * foco e teclado) mas escondido; a área grande é o rótulo dele.
 */
export function CampoArquivo({
  rotulo,
  accept,
  onArquivo,
  erro,
  mensagemTipoInvalido,
  dica,
}: {
  rotulo: string;
  accept: string;
  /** Recebe o arquivo escolhido, ou `null` quando o tipo não é aceito. */
  onArquivo(arquivo: File | null): void;
  /** Erro vindo de fora (por exemplo, a resposta do servidor). */
  erro?: string | undefined;
  mensagemTipoInvalido?: string;
  dica?: string;
}) {
  const id = useId();
  const idErro = `${id}-erro`;
  const idDica = `${id}-dica`;
  const idRotulo = `${id}-rotulo`;
  const [escolhido, setEscolhido] = useState<File | null>(null);
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const mensagem = erroLocal ?? erro ?? null;

  function aoMudar(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0] ?? null;
    if (!arquivo) return;
    if (!aceita(arquivo, accept)) {
      setEscolhido(null);
      setErroLocal(mensagemTipoInvalido ?? textos.campoArquivo.tipoInvalido(accept));
      onArquivo(null);
      return;
    }
    setErroLocal(null);
    setEscolhido(arquivo);
    onArquivo(arquivo);
  }

  const descritoPor = [mensagem ? idErro : null, dica ? idDica : null].filter(Boolean).join(' ');
  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={id}
        className={`flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-dashed p-4 text-center focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-marca ${
          mensagem ? 'border-perigo' : 'border-campo'
        } bg-superficie hover:bg-fundo`}
      >
        <Icone nome={escolhido ? 'arquivo' : 'upload'} className="size-6 text-texto-2" />
        <span id={idRotulo} className="text-sm font-medium">
          {rotulo}
        </span>
        <span className="text-sm text-texto-2">
          {escolhido ? `${escolhido.name} · ${tamanhoLegivel(escolhido.size)}` : textos.campoArquivo.escolher}
        </span>
      </label>
      <input
        id={id}
        type="file"
        aria-labelledby={idRotulo}
        accept={accept}
        onChange={aoMudar}
        aria-invalid={mensagem ? true : undefined}
        {...(descritoPor ? { 'aria-describedby': descritoPor } : {})}
        className="sr-only"
      />
      {dica && (
        <p id={idDica} className="text-sm text-texto-2">
          {dica}
        </p>
      )}
      {mensagem && (
        <p id={idErro} role="alert" className="text-sm text-perigo">
          {mensagem}
        </p>
      )}
    </div>
  );
}
