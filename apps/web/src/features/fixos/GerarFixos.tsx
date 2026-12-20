import type { ResultadoGeracaoDto } from '@extrato/shared';
import { useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { mensagemDoErro } from '../../lib/erros';
import { formatarData } from '../../lib/formatadores';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import { useGerarFixos, usePreviaGeracao } from './api';

const T = textos.fixos;

export interface GerarFixosProps {
  /** `AAAA-MM`. */
  competencia: string;
  onConcluido(resultado: ResultadoGeracaoDto): void;
  onCancelar?(): void;
}

/** HU-14: prévia dos fixos do mês e geração dos lançamentos (reutilizado no S-04). */
export function GerarFixos({ competencia, onConcluido, onCancelar }: GerarFixosProps) {
  const formatarBRL = useFormatarBRL();
  const previa = usePreviaGeracao(competencia, true);
  const gerar = useGerarFixos();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const itens = previa.data?.itens ?? [];
  const pendentes = itens.filter((i) => !i.jaGerado).length;

  async function confirmar() {
    setMensagem(null);
    try {
      onConcluido(await gerar.mutateAsync(competencia));
    } catch (e) {
      setMensagem(mensagemDoErro(e));
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <EstadoConsulta consulta={previa} vazio={{ mensagem: T.nadaAGerar }}>
        {pendentes === 0 && <p>{T.nadaAGerar}</p>}
        <ul className="divide-y divide-linha">
          {itens.map((i) => (
            <li key={i.recorrenciaId} className="min-h-11 py-2">
              {[
                i.descricao,
                `${formatarData(i.data).slice(0, 5)}`,
                i.jaGerado ? T.jaGerado : formatarBRL(i.valor),
                !i.jaGerado && i.valorVariavel ? T.aConfirmar : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </li>
          ))}
        </ul>
        {pendentes > 0 && (
          <button
            type="button"
            className={BOTAO_PRIMARIO}
            disabled={gerar.isPending}
            onClick={() => void confirmar()}
          >
            {T.confirmar}
          </button>
        )}
      </EstadoConsulta>
      {onCancelar && (
        <div>
          <button type="button" className={BOTAO_SECUNDARIO} onClick={onCancelar}>
            {textos.cadastros.cancelar}
          </button>
        </div>
      )}
    </div>
  );
}
