import type { StatusAssinaturaDto, UsuarioAdminDto } from '@extrato/shared';
import { useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useAlterarAssinatura, usePlanos } from './api';
import { CamposDeLimites, limitesParaTextos, textosParaLimites } from './CamposDeLimites';

const T = textos.adminPlanos;
const STATUS: StatusAssinaturaDto[] = ['TESTE', 'ATIVA', 'SOMENTE_LEITURA', 'CANCELADA'];

/** D2 (ADR-18): plano, situação, cota extra e cortesia de uma conta, sempre com motivo. Sem dado financeiro (D-11). */
export function DialogoAssinatura({ usuario, onFechar }: { usuario: UsuarioAdminDto; onFechar(): void }) {
  const planos = usePlanos();
  const alterar = useAlterarAssinatura();
  const { anunciar } = useAvisos();
  const atual = usuario.assinatura;
  const [planoId, setPlanoId] = useState(atual?.plano.id ?? '');
  const [status, setStatus] = useState<StatusAssinaturaDto>(atual?.status ?? 'ATIVA');
  const [extra, setExtra] = useState(limitesParaTextos(atual?.limitesExtra ?? {}));
  const [cortesia, setCortesia] = useState('');
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    try {
      await alterar.mutateAsync({
        id: usuario.id,
        planoId: Number(planoId),
        status,
        limitesExtra: textosParaLimites(extra),
        cortesiaAte: cortesia ? new Date(cortesia).toISOString() : null,
        motivo: motivo.trim(),
      });
      anunciar(T.assinaturaSalva);
      onFechar();
    } catch (x) {
      setErro(mensagemDoErro(x));
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={T.tituloAssinatura(usuario.nome)}
      className="rounded-2xl border border-linha p-3"
    >
      <EstadoConsulta consulta={planos} vazio={{ mensagem: textos.estado.vazio }}>
        <form onSubmit={(e) => void enviar(e)} className="flex flex-col gap-3" noValidate>
          <h2 className="text-base font-semibold">{T.tituloAssinatura(usuario.nome)}</h2>
          <div className="flex flex-col gap-1">
            <label htmlFor={`plano-${usuario.id}`} className="text-sm font-medium">
              {T.plano}
            </label>
            <select
              id={`plano-${usuario.id}`}
              className={CLASSE_SELECT}
              value={planoId}
              onChange={(e) => setPlanoId(e.target.value)}
            >
              {planos.data?.itens
                .filter((p) => p.ativo || p.id === atual?.plano.id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`status-${usuario.id}`} className="text-sm font-medium">
              {T.status}
            </label>
            <select
              id={`status-${usuario.id}`}
              className={CLASSE_SELECT}
              value={status}
              onChange={(e) => setStatus(e.target.value as StatusAssinaturaDto)}
            >
              {STATUS.map((s) => (
                <option key={s} value={s}>
                  {T.status_[s]}
                </option>
              ))}
            </select>
          </div>
          <CampoTexto
            rotulo={T.cortesiaAte}
            type="datetime-local"
            value={cortesia}
            onChange={(e) => setCortesia(e.target.value)}
          />
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">{T.limitesExtra}</legend>
            <CamposDeLimites valores={extra} aoMudar={(r, v) => setExtra((l) => ({ ...l, [r]: v }))} />
          </fieldset>
          <CampoTexto
            rotulo={T.motivo}
            value={motivo}
            maxLength={200}
            onChange={(e) => setMotivo(e.target.value)}
          />
          {erro && <Aviso tom="erro">{erro}</Aviso>}
          <div className="flex gap-2">
            <button type="submit" className={BOTAO_PRIMARIO} disabled={alterar.isPending}>
              {T.salvar}
            </button>
            <button
              type="button"
              className={BOTAO_SECUNDARIO}
              disabled={alterar.isPending}
              onClick={onFechar}
            >
              {T.cancelar}
            </button>
          </div>
        </form>
      </EstadoConsulta>
    </div>
  );
}
