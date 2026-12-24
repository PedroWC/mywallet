import { type FuncionalidadeDto, type PlanoDto, parseValorBRL } from '@extrato/shared';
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
const FUNCIONALIDADES = Object.keys(textos.funcionalidades) as FuncionalidadeDto[];

/** D2 (ADR-18), D-13: edita nome, situação, preço, recursos e limites de um plano; o motivo é obrigatório e vai à auditoria. */
export function DialogoPlano({ plano, onFechar }: { plano: PlanoDto; onFechar(): void }) {
  const atualizar = useAtualizarPlano();
  const { anunciar } = useAvisos();
  const [nome, setNome] = useState(plano.nome);
  const [ativo, setAtivo] = useState(plano.ativo);
  const [padrao, setPadrao] = useState(plano.padrao);
  const [limites, setLimites] = useState(limitesParaTextos(plano.limites));
  const [preco, setPreco] = useState(
    plano.precoMensalCentavos === null ? '' : (plano.precoMensalCentavos / 100).toFixed(2).replace('.', ','),
  );
  const [erroPreco, setErroPreco] = useState<string>();
  const [funcionalidades, setFuncionalidades] = useState(plano.funcionalidades);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const precoMensalCentavos = preco.trim() === '' ? null : parseValorBRL(preco);
    const precoErrado = preco.trim() !== '' && !(precoMensalCentavos !== null && precoMensalCentavos > 0);
    setErroPreco(precoErrado ? T.precoInvalido : undefined);
    if (precoErrado) return;
    try {
      await atualizar.mutateAsync({
        id: plano.id,
        nome: nome.trim(),
        ativo,
        padrao,
        limites: textosParaLimites(limites),
        funcionalidades,
        precoMensalCentavos,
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
        <CampoTexto
          rotulo={T.preco}
          inputMode="decimal"
          value={preco}
          erro={erroPreco}
          onChange={(e) => setPreco(e.target.value)}
        />
        <fieldset className="flex flex-col">
          <legend className="text-sm font-medium">{T.funcionalidades}</legend>
          {FUNCIONALIDADES.map((f) => (
            <label key={f} className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={funcionalidades[f] !== false}
                onChange={(e) => setFuncionalidades((atual) => ({ ...atual, [f]: e.target.checked }))}
              />
              {textos.funcionalidades[f]}
            </label>
          ))}
        </fieldset>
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
