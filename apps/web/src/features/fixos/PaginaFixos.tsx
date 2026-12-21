import { formatarCompetenciaCurta, type RecorrenciaDto, type SugestaoDeFixoDto } from '@extrato/shared';
import { useId, useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { ConfirmarAcao } from '../../components/ConfirmarAcao';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Folha } from '../../components/Folha';
import { GrupoDeLista, LinhaDeLista } from '../../components/LinhaDeLista';
import { SeletorDeMes } from '../../components/SeletorDeMes';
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
import { ordenarPorDia, resumirFixos } from './resumo';
import { SugestoesDeFixo } from './SugestoesDeFixo';

const T = textos.fixos;

type Painel = 'acoes' | 'editar' | 'encerrar' | 'excluir';
type Aberta = { modo: 'novo'; sugestao?: SugestaoDeFixoDto } | { modo: 'item'; id: number; painel: Painel };

function situacaoTexto(r: RecorrenciaDto): string {
  if (r.situacao === 'PAUSADA') return T.pausado;
  if (r.situacao === 'ENCERRADA' && r.fimCompetencia) {
    return T.encerradoEm(formatarCompetenciaCurta(r.fimCompetencia));
  }
  return T.ativo;
}

function Resumo({ itens }: { itens: RecorrenciaDto[] }) {
  const { saem, entram, semReferencia } = resumirFixos(itens);
  return (
    <section aria-label={T.resumo.regiao} className="flex flex-col gap-2">
      <dl className="grid grid-cols-2 gap-3">
        <div className="flex min-w-0 flex-col gap-1 rounded-2xl bg-superficie p-4">
          <dt className="text-sm text-texto-2">{T.resumo.saem}</dt>
          <dd className="m-0">
            <Valor centavos={saem} tamanho="grande" />
          </dd>
        </div>
        <div className="flex min-w-0 flex-col gap-1 rounded-2xl bg-superficie p-4">
          <dt className="text-sm text-texto-2">{T.resumo.entram}</dt>
          <dd className="m-0">
            <Valor centavos={entram} tamanho="grande" tom="ok" />
          </dd>
        </div>
      </dl>
      {semReferencia > 0 && <Aviso tom="info">{T.resumo.semReferencia(semReferencia)}</Aviso>}
    </section>
  );
}

/** Ações de um fixo dentro da folha: editar, pausar/retomar, encerrar e excluir (HU-13). */
function AcoesDoFixo({
  fixo,
  mesAtual,
  painel,
  mudarPainel,
  fechar,
}: {
  fixo: RecorrenciaDto;
  mesAtual: string | undefined;
  painel: Painel;
  mudarPainel(p: Painel): void;
  fechar(): void;
}) {
  const { anunciar } = useAvisos();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [fim, setFim] = useState(mesAtual ?? '');
  const [erroFim, setErroFim] = useState<string | undefined>();
  const pausar = usePausarRecorrencia();
  const retomar = useRetomarRecorrencia();
  const encerrar = useEncerrarRecorrencia();
  const excluir = useExcluirRecorrencia();
  const encerrada = fixo.situacao === 'ENCERRADA';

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

  if (painel === 'encerrar') {
    return (
      <div className="flex flex-col gap-3">
        {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
        <SeletorDeMes rotulo={T.encerrarEm} valor={fim} onChange={setFim} />
        {erroFim && (
          <p role="alert" className="text-sm text-perigo">
            {erroFim}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            className={BOTAO_PRIMARIO}
            disabled={encerrar.isPending}
            onClick={() => void confirmarEncerrar()}
          >
            {T.confirmar}
          </button>
          <button type="button" className={BOTAO_SECUNDARIO} onClick={() => mudarPainel('acoes')}>
            {textos.cadastros.cancelar}
          </button>
        </div>
      </div>
    );
  }

  if (painel === 'excluir') {
    return (
      <ConfirmarAcao
        texto={T.confirmarExclusao(fixo.descricao)}
        rotuloConfirmar={T.confirmar}
        rotuloCancelar={textos.cadastros.cancelar}
        onCancelar={() => mudarPainel('acoes')}
        onConfirmar={async (segundoPasso) => {
          // Segundo passo: o fixo já gerou lançamentos e não pode ser excluído; o caminho é encerrar.
          if (segundoPasso) {
            mudarPainel('encerrar');
            return undefined;
          }
          try {
            await excluir.mutateAsync(fixo.id);
            fechar();
            anunciar(textos.cadastros.excluido(fixo.descricao));
            return undefined;
          } catch (e) {
            if (e instanceof ErroApi && e.code === 'RECORRENCIA_COM_LANCAMENTOS' && !encerrada) {
              return { segundoPasso: { texto: mensagemDoErro(e), rotuloConfirmar: T.encerrar } };
            }
            throw e;
          }
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <p className="text-texto-2">
        {[T.diaN(fixo.diaMes), situacaoTexto(fixo), fixo.valorVariavel ? T.valorVariaEtiqueta : null]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <div className="flex flex-col gap-2">
        {!encerrada && (
          <button type="button" className={BOTAO_SECUNDARIO} onClick={() => mudarPainel('editar')}>
            {textos.cadastros.editar}
          </button>
        )}
        {fixo.situacao === 'ATIVA' && (
          <button
            type="button"
            className={BOTAO_SECUNDARIO}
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
            disabled={retomar.isPending}
            onClick={() => void mudarSituacao('retomar')}
          >
            {T.retomar}
          </button>
        )}
        {!encerrada && (
          <button type="button" className={BOTAO_SECUNDARIO} onClick={() => mudarPainel('encerrar')}>
            {T.encerrar}
          </button>
        )}
        <button type="button" className={BOTAO_SECUNDARIO} onClick={() => mudarPainel('excluir')}>
          {T.excluir}
        </button>
      </div>
    </div>
  );
}

/** S-08: fixos (HU-13) e geração do mês (HU-14). */
export function PaginaFixos() {
  const consulta = useRecorrencias();
  const hoje = usePadroes().data?.hoje;
  const mesAtual = hoje?.slice(0, 7);
  const idForm = useId();
  const [aberta, setAberta] = useState<Aberta | null>(null);
  const [pendente, setPendente] = useState(false);
  const [gerando, setGerando] = useState(false);
  const { anunciar } = useAvisos();

  const itens = consulta.data?.itens ?? [];
  const ordenados = ordenarPorDia(itens);
  const selecionado = aberta?.modo === 'item' ? (itens.find((i) => i.id === aberta.id) ?? null) : null;

  function fechar() {
    setAberta(null);
    setPendente(false);
  }

  function concluirForm() {
    fechar();
    anunciar(textos.cadastros.salvo);
  }

  const botaoAdicionar = (
    <button type="button" className={BOTAO_PRIMARIO} onClick={() => setAberta({ modo: 'novo' })}>
      {T.adicionar}
    </button>
  );

  const editando = aberta?.modo === 'item' && aberta.painel === 'editar';
  const comFormulario = aberta?.modo === 'novo' || editando;
  const titulo =
    aberta?.modo === 'novo' ? T.tituloNovo : selecionado ? T.tituloEditar(selecionado.descricao) : '';

  function conteudoDaFolha() {
    if (aberta?.modo === 'novo') {
      return (
        <FormRecorrencia
          item={null}
          inicial={aberta.sugestao}
          mesAtual={mesAtual}
          aoConcluir={concluirForm}
          idForm={idForm}
          aoPendente={setPendente}
        />
      );
    }
    if (aberta?.modo !== 'item' || !selecionado) return null;
    const id = aberta.id;
    if (aberta.painel === 'editar') {
      return (
        <FormRecorrencia
          item={selecionado}
          mesAtual={mesAtual}
          aoConcluir={concluirForm}
          idForm={idForm}
          aoPendente={setPendente}
        />
      );
    }
    return (
      <AcoesDoFixo
        fixo={selecionado}
        mesAtual={mesAtual}
        painel={aberta.painel}
        mudarPainel={(painel) => setAberta({ modo: 'item', id, painel })}
        fechar={fechar}
      />
    );
  }

  return (
    <section className="flex flex-col gap-4">
      <CabecalhoSubpagina titulo={T.titulo} voltarPara="/mais" rotuloVoltar={textos.paginas.mais} />
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.vazio, acao: botaoAdicionar }}>
        <Resumo itens={itens} />
        <div className="flex justify-end">{botaoAdicionar}</div>
        <GrupoDeLista>
          {ordenados.map((f) => (
            <LinhaDeLista
              key={f.id}
              titulo={f.descricao}
              subtitulo={[
                T.diaN(f.diaMes),
                f.tipo === 'DESPESA' ? null : T.tipos[f.tipo],
                f.situacao === 'ATIVA' ? null : situacaoTexto(f),
                f.valorVariavel ? T.valorVariaEtiqueta : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              direita={
                <span className="whitespace-nowrap">
                  <Valor centavos={f.valorPadrao} tamanho="pequeno" />
                  {T.mes}
                </span>
              }
              rotuloAcessivel={T.acoesDe(f.descricao)}
              onClick={() => setAberta({ modo: 'item', id: f.id, painel: 'acoes' })}
            />
          ))}
        </GrupoDeLista>
      </EstadoConsulta>
      <SugestoesDeFixo recolhivel aoCriar={(sugestao) => setAberta({ modo: 'novo', sugestao })} />
      {itens.length > 0 && mesAtual && (
        <section aria-label={T.gerar} className="flex flex-col gap-3">
          <div>
            <button
              type="button"
              className={BOTAO_SECUNDARIO}
              aria-expanded={gerando}
              onClick={() => setGerando(true)}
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
              }}
              onCancelar={() => setGerando(false)}
            />
          )}
        </section>
      )}
      {aberta && (aberta.modo === 'novo' || selecionado) && (
        <Folha
          titulo={titulo || (selecionado?.descricao ?? '')}
          onFechar={fechar}
          rodape={
            comFormulario ? (
              <>
                <button type="button" className={BOTAO_SECUNDARIO} onClick={fechar}>
                  {textos.cadastros.cancelar}
                </button>
                <button type="submit" form={idForm} className={BOTAO_PRIMARIO} disabled={pendente}>
                  {textos.cadastros.salvar}
                </button>
              </>
            ) : undefined
          }
        >
          {conteudoDaFolha()}
        </Folha>
      )}
    </section>
  );
}
