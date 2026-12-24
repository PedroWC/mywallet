import { parseValorBRL, type UsuarioAdminDto } from '@extrato/shared';
import { type FormEvent, useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { mensagemDoErro } from '../../lib/erros';
import { hojeNoFuso } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { usePlanosPublicos } from '../plano/api';
import { usePlanos, useRegistrarPagamento } from './api';
import { usePermissoes } from './permissoes';

const T = textos.adminCobranca;

/** O catálogo inteiro é do ADMIN; o FINANCEIRO usa a tabela pública de preços (RN-PAP-01). */
function usePlanosParaPagamento() {
  const catalogo = usePermissoes().pode('SISTEMA');
  const doAdmin = usePlanos({ ativa: catalogo });
  const publicos = usePlanosPublicos({ ativa: !catalogo });
  if (catalogo) {
    const vendidos = (doAdmin.data?.itens ?? []).filter((p) => p.ativo && p.precoMensalCentavos !== null);
    return { planos: doAdmin, vendidos, semPlano: T.semPlanoComPreco };
  }
  const vendidos = (publicos.data?.planos ?? []).filter((p) => p.precoMensalCentavos !== null);
  return { planos: publicos, vendidos, semPlano: T.semPlanoAVenda };
}

/** B6: registra um pagamento recebido por fora (Pix direto, por exemplo). Vale um mês do plano. */
export function DialogoPagamento({ usuario, onFechar }: { usuario: UsuarioAdminDto; onFechar(): void }) {
  const { planos, vendidos, semPlano } = usePlanosParaPagamento();
  const registrar = useRegistrarPagamento();
  const { anunciar } = useAvisos();
  const [chave] = useState(() => crypto.randomUUID());
  const [planoId, setPlanoId] = useState('');
  const [valor, setValor] = useState('');
  const [dia, setDia] = useState(() => hojeNoFuso());
  const [observacao, setObservacao] = useState('');
  const [erros, setErros] = useState<{ valor?: string; dia?: string }>({});

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const centavos = parseValorBRL(valor);
    const plano = planoId || vendidos[0]?.id;
    const valorOk = centavos !== null && centavos > 0;
    setErros({ ...(valorOk ? {} : { valor: T.valorInvalido }), ...(dia ? {} : { dia: T.dataInvalida }) });
    if (!valorOk || !dia || !plano) return;
    try {
      await registrar.mutateAsync({
        usuarioId: usuario.id,
        chave,
        planoId: Number(plano),
        valorCentavos: centavos,
        // Hoje vale agora; outro dia, o meio-dia dele: a hora exata não é conhecida.
        recebidoEm: dia === hojeNoFuso() ? new Date().toISOString() : `${dia}T12:00:00-04:00`,
        ...(observacao.trim() ? { observacao: observacao.trim() } : {}),
      });
      anunciar(T.registrado);
      onFechar();
    } catch {
      // O erro aparece no formulário (`registrar.isError`).
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={T.tituloRegistrar(usuario.nome)}
      className="rounded-2xl border border-linha p-3"
    >
      <EstadoConsulta consulta={planos} vazio={{ mensagem: textos.estado.vazio }}>
        <form noValidate onSubmit={(e) => void enviar(e)} className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">{T.tituloRegistrar(usuario.nome)}</h2>
          <p className="text-sm text-texto-2">{T.ajudaRegistrar}</p>
          {vendidos.length === 0 && <Aviso tom="info">{semPlano}</Aviso>}
          <div className="flex flex-col gap-1">
            <label htmlFor={`pagamento-plano-${usuario.id}`} className="text-sm font-medium">
              {T.plano}
            </label>
            <select
              id={`pagamento-plano-${usuario.id}`}
              className={CLASSE_SELECT}
              value={planoId || (vendidos[0]?.id ?? '')}
              onChange={(e) => setPlanoId(e.target.value)}
            >
              {vendidos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </div>
          <CampoTexto
            rotulo={T.valor}
            inputMode="decimal"
            value={valor}
            erro={erros.valor}
            onChange={(e) => setValor(e.target.value)}
          />
          <CampoTexto
            rotulo={T.recebidoEm}
            type="date"
            max={hojeNoFuso()}
            value={dia}
            erro={erros.dia}
            onChange={(e) => setDia(e.target.value)}
          />
          <CampoTexto
            rotulo={T.observacao}
            value={observacao}
            maxLength={200}
            onChange={(e) => setObservacao(e.target.value)}
          />
          {registrar.isError && <Aviso tom="erro">{mensagemDoErro(registrar.error)}</Aviso>}
          <div className="flex gap-2">
            <button
              type="submit"
              className={BOTAO_PRIMARIO}
              disabled={registrar.isPending || vendidos.length === 0}
            >
              {T.registrar}
            </button>
            <button
              type="button"
              className={BOTAO_SECUNDARIO}
              disabled={registrar.isPending}
              onClick={onFechar}
            >
              {textos.admin.cancelar}
            </button>
          </div>
        </form>
      </EstadoConsulta>
    </div>
  );
}
