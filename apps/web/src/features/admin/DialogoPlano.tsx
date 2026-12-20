import type { PlanoDto } from '@extrato/shared';
import { useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useAtualizarPlano } from './api';
import { CamposDeLimites, limitesParaTextos, textosParaLimites } from './CamposDeLimites';

const T = textos.adminPlanos;

/** D2 (ADR-18): edita nome, situação e limites de um plano; o motivo é obrigatório e vai à auditoria. */
export function DialogoPlano({ plano, onFechar }: { plano: PlanoDto; onFechar(): void }) {
  const atualizar = useAtualizarPlano();
  const { anunciar } = useAvisos();
  const [nome, setNome] = useState(plano.nome);
  const [ativo, setAtivo] = useState(plano.ativo);
  const [padrao, setPadrao] = useState(plano.padrao);
  const [limites, setLimites] = useState(limitesParaTextos(plano.limites));
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    try {
      await atualizar.mutateAsync({
        id: plano.id,
        nome: nome.trim(),
        ativo,
        padrao,
        limites: textosParaLimites(limites),
        motivo: motivo.trim(),
      });
      anunciar(T.salvo);
      onFechar();
    } catch (x) {
      setErro(mensagemDoErro(x));
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={T.editar(plano.nome)}
      className="rounded-2xl border border-linha p-3"
    >
      <form onSubmit={(e) => void enviar(e)} className="flex flex-col gap-3" noValidate>
        <h2 className="text-base font-semibold">{T.editar(plano.nome)}</h2>
        <CampoTexto rotulo={T.nome} value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} />
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
          {T.ativo}
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={padrao} onChange={(e) => setPadrao(e.target.checked)} />
          {T.padrao}
        </label>
        <CamposDeLimites valores={limites} aoMudar={(r, v) => setLimites((l) => ({ ...l, [r]: v }))} />
        <CampoTexto
          rotulo={T.motivo}
          value={motivo}
          maxLength={200}
          onChange={(e) => setMotivo(e.target.value)}
        />
        {erro && <Aviso tom="erro">{erro}</Aviso>}
        <div className="flex gap-2">
          <button type="submit" className={BOTAO_PRIMARIO} disabled={atualizar.isPending}>
            {T.salvar}
          </button>
          <button
            type="button"
            className={BOTAO_SECUNDARIO}
            disabled={atualizar.isPending}
            onClick={onFechar}
          >
            {T.cancelar}
          </button>
        </div>
      </form>
    </div>
  );
}
