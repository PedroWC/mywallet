import { formatarCompetenciaCurta, type RecorrenciaDto, type SugestaoDeFixoDto } from '@extrato/shared';
import { useEffect, useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PERIGO, BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Valor } from '../../components/Valor';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { usePadroes } from '../lancamentos/api';
import {
  useEncerrarRecorrencia,
  useExcluirRecorrencia,
  usePausarRecorrencia,
  useRecorrencias,
  useRetomarRecorrencia,
} from './api';
import { FormRecorrencia } from './FormRecorrencia';
import { GerarFixos } from './GerarFixos';
import { SugestoesDeFixo } from './SugestoesDeFixo';

const T = textos.fixos;
const ID_ADICIONAR = 'fixos-adicionar';
const ID_GERAR = 'fixos-gerar';
const idAcoes = (id: number) => `fixo-${id}-acoes`;

type Painel = 'menu' | 'encerrar' | 'excluir' | 'editar';

function situacaoTexto(r: RecorrenciaDto): string {
  if (r.situacao === 'PAUSADA') return T.pausado;
  if (r.situacao === 'ENCERRADA' && r.fimCompetencia) {
    return T.encerradoEm(formatarCompetenciaCurta(r.fimCompetencia));
  }
  return T.ativo;
}

function ItemFixo({
  fixo,
  mesAtual,
  focar,
}: {
  fixo: RecorrenciaDto;
  mesAtual: string | undefined;
  focar(id: string): void;
}) {
  const [painel, setPainel] = useState<Painel | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [comLancamentos, setComLancamentos] = useState(false);
  const [fim, setFim] = useState('');
  const [erroFim, setErroFim] = useState<string | undefined>();
  const pausar = usePausarRecorrencia();
  const retomar = useRetomarRecorrencia();
  const encerrar = useEncerrarRecorrencia();
  const excluir = useExcluirRecorrencia();
  const idNome = `fixo-${fixo.id}-nome`;

  function fechar() {
    setPainel(null);
    setMensagem(null);
    setComLancamentos(false);
    setErroFim(undefined);
    focar(idAcoes(fixo.id));
  }

  function abrir(p: Painel) {
    setMensagem(null);
    setComLancamentos(false);
    setPainel(p);
  }

  async function mudarSituacao(acao: 'pausar' | 'retomar') {
    setMensagem(null);
    try {
      await (acao === 'pausar' ? pausar : retomar).mutateAsync(fixo.id);
      fechar();
    } catch (e) {
      setMensagem(mensagemDoErro(e));
    }
  }

  async function confirmarEncerrar() {
    if (fim === '') {
      setErroFim(T.encerrarObrigatorio);
      return;
    }
    setErroFim(undefined);
    setMensagem(null);
    try {
      await encerrar.mutateAsync({ id: fixo.id, fimCompetencia: fim });
      fechar();
    } catch (e) {
      setMensagem(mensagemDoErro(e));
    }
  }

  async function confirmarExcluir() {
    setMensagem(null);
    try {
      await excluir.mutateAsync(fixo.id);
      focar(ID_ADICIONAR);
    } catch (e) {
      setMensagem(mensagemDoErro(e));
      setComLancamentos(e instanceof ErroApi && e.code === 'RECORRENCIA_COM_LANCAMENTOS');
    }
  }

  if (painel === 'editar') {
    return <FormRecorrencia item={fixo} mesAtual={mesAtual} aoConcluir={fechar} />;
  }

  const encerrada = fixo.situacao === 'ENCERRADA';
  return (
    <>
      <div className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 py-1">
        <span id={idNome} className="font-medium">
          {fixo.descricao}
        </span>
        <span className="text-sm text-texto-2">
          <Valor centavos={fixo.valorPadrao} tamanho="pequeno" />
          {T.mes} · {T.diaN(fixo.diaMes)}
        </span>
        <span className="rounded-full border border-linha px-2 text-sm text-texto-2">
          {situacaoTexto(fixo)}
        </span>
        {fixo.valorVariavel && (
          <span className="rounded-full border border-linha px-2 text-sm text-texto-2">
            {T.valorVariaEtiqueta}
          </span>
        )}
      </div>
      {mensagem && painel !== 'excluir' && <Aviso tom="erro">{mensagem}</Aviso>}
      <div className="flex flex-wrap gap-2 pb-2">
        <button
          type="button"
          id={idAcoes(fixo.id)}
          className={BOTAO_SECUNDARIO}
          aria-expanded={painel === 'menu'}
          aria-label={T.acoesDe(fixo.descricao)}
          onClick={() => (painel === null ? abrir('menu') : fechar())}
        >
          ⋯
        </button>
        {painel === 'menu' && (
          <>
            {!encerrada && (
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                aria-describedby={idNome}
                onClick={() => abrir('editar')}
              >
                {textos.cadastros.editar}
              </button>
            )}
            {fixo.situacao === 'ATIVA' && (
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                aria-describedby={idNome}
                disabled={pausar.isPending}
                onClick={() => void mudarSituacao('pausar')}
              >
                {T.pausar}
              </button>
            )}
            {fixo.situacao === 'PAUSADA' && (
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                aria-describedby={idNome}
                disabled={retomar.isPending}
                onClick={() => void mudarSituacao('retomar')}
              >
                {T.retomar}
              </button>
            )}
            {!encerrada && (
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                aria-describedby={idNome}
                onClick={() => abrir('encerrar')}
              >
                {T.encerrar}
              </button>
            )}
            <button
              type="button"
              className={BOTAO_SECUNDARIO}
              aria-describedby={idNome}
              onClick={() => abrir('excluir')}
            >
              {T.excluir}
            </button>
          </>
        )}
      </div>
      {painel === 'encerrar' && (
        <div className="flex flex-col gap-2 pb-2">
          {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
          <CampoTexto
            rotulo={T.encerrarEm}
            type="month"
            value={fim}
            erro={erroFim}
            onChange={(e) => setFim(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              className={BOTAO_PERIGO}
              disabled={encerrar.isPending}
              onClick={() => void confirmarEncerrar()}
            >
              {T.confirmar}
            </button>
            <button type="button" className={BOTAO_SECUNDARIO} onClick={fechar}>
              {textos.cadastros.cancelar}
            </button>
          </div>
        </div>
      )}
      {painel === 'excluir' && (
        <div className="flex flex-col gap-2 pb-2">
          <p>{T.confirmarExclusao(fixo.descricao)}</p>
          {mensagem && (
            <div className="flex flex-col items-start gap-2">
              <Aviso tom="erro">{mensagem}</Aviso>
              {comLancamentos && !encerrada && (
                <button type="button" className={BOTAO_PRIMARIO} onClick={() => abrir('encerrar')}>
                  {T.encerrar}
                </button>
              )}
            </div>
          )}
          <div className="flex gap-2">
            {!comLancamentos && (
              <button
                type="button"
                className={BOTAO_PERIGO}
                disabled={excluir.isPending}
                onClick={() => void confirmarExcluir()}
              >
                {T.confirmar}
              </button>
            )}
            <button type="button" className={BOTAO_SECUNDARIO} onClick={fechar}>
              {textos.cadastros.cancelar}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** S-08: fixos (HU-13) e geração do mês (HU-14). */
export function PaginaFixos() {
  const consulta = useRecorrencias();
  const hoje = usePadroes().data?.hoje;
  const mesAtual = hoje?.slice(0, 7);
  const [adicionando, setAdicionando] = useState(false);
  const [sugestao, setSugestao] = useState<SugestaoDeFixoDto | undefined>();
  const [gerando, setGerando] = useState(false);
  const { anunciar } = useAvisos();
  const [foco, setFoco] = useState<string | null>(null);

  // Devolve o foco ao botão que abriu o formulário/confirmação depois que ele volta à tela.
  useEffect(() => {
    if (foco === null) return;
    document.getElementById(foco)?.focus();
    setFoco(null);
  }, [foco]);

  const itens = consulta.data?.itens ?? [];
  const botaoAdicionar = (
    <button type="button" id={ID_ADICIONAR} className={BOTAO_PRIMARIO} onClick={() => setAdicionando(true)}>
      {T.adicionar}
    </button>
  );

  return (
    <section className="flex flex-col gap-4">
      <h1>{T.titulo}</h1>
      <EstadoConsulta
        consulta={consulta}
        vazio={{ mensagem: T.vazio, acao: adicionando ? null : botaoAdicionar }}
      >
        <ul className="divide-y divide-linha">
          {itens.map((f) => (
            <li key={f.id}>
              <ItemFixo fixo={f} mesAtual={mesAtual} focar={setFoco} />
            </li>
          ))}
        </ul>
        {!adicionando && <div>{botaoAdicionar}</div>}
      </EstadoConsulta>
      {!adicionando && (
        <SugestoesDeFixo
          aoCriar={(s) => {
            setSugestao(s);
            setAdicionando(true);
          }}
        />
      )}
      {adicionando && (
        <FormRecorrencia
          item={null}
          inicial={sugestao}
          mesAtual={mesAtual}
          aoConcluir={() => {
            setAdicionando(false);
            setSugestao(undefined);
            setFoco(ID_ADICIONAR);
          }}
        />
      )}
      {itens.length > 0 && mesAtual && (
        <section aria-label={T.gerar} className="flex flex-col gap-3">
          <div>
            <button
              type="button"
              id={ID_GERAR}
              className={BOTAO_SECUNDARIO}
              aria-expanded={gerando}
              onClick={() => {
                setGerando(true);
              }}
            >
              {T.gerarDe(formatarCompetenciaCurta(mesAtual))}
            </button>
          </div>
          {gerando && (
            <GerarFixos
              competencia={mesAtual}
              onConcluido={(r) => {
                setGerando(false);
                anunciar(T.gerados(r.criados));
                setFoco(ID_GERAR);
              }}
              onCancelar={() => {
                setGerando(false);
                setFoco(ID_GERAR);
              }}
            />
          )}
        </section>
      )}
    </section>
  );
}
