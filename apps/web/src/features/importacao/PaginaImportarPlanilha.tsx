import {
  PALAVRAS_ESTORNO_PADRAO,
  PALAVRAS_RECEITA_PADRAO,
  type PreviaPlanilhaDto,
  type ResultadoImportacaoDto,
  TAMANHO_MAXIMO_PLANILHA,
} from '@extrato/shared';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { CampoArquivo } from '../../components/CampoArquivo';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, LINK } from '../../components/classes';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useImportarPlanilha, usePreviaPlanilha } from './api';
import { type EstadoMapeamento, MapeamentoProprietarios, paraMapeamento } from './MapeamentoProprietarios';

const T = textos.importacao;

/** Título de passo: recebe o foco ao aparecer, para leitores de tela e teclado seguirem o fluxo. */
function TituloDoPasso({ id, children }: { id: string; children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <h2 id={id} ref={ref} tabIndex={-1} className="text-xl font-bold">
      {children}
    </h2>
  );
}

function validarTamanho(f: File): string | null {
  return f.size > TAMANHO_MAXIMO_PLANILHA ? T.grande : null;
}

/** UX-06: onde o usuário está no caminho arquivo → mapeamento → prévia → importação. */
function Etapas({ atual }: { atual: number }) {
  return (
    <ol aria-label={T.etapas.titulo} className="m-0 flex list-none flex-wrap gap-2 p-0 text-sm">
      {T.etapas.nomes.map((nome, i) => (
        <li
          key={nome}
          {...(i + 1 === atual ? { 'aria-current': 'step' as const } : {})}
          className={`rounded-full border px-3 py-1 ${i + 1 === atual ? 'border-marca font-semibold' : 'border-linha text-texto-2'}`}
        >
          {i + 1}. {nome}
        </li>
      ))}
    </ol>
  );
}

export function PaginaImportarPlanilha() {
  const previaMut = usePreviaPlanilha();
  const importarMut = useImportarPlanilha();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [lida, setLida] = useState<PreviaPlanilhaDto | null>(null);
  const [previa, setPrevia] = useState<PreviaPlanilhaDto | null>(null);
  const [resultado, setResultado] = useState<ResultadoImportacaoDto | null>(null);
  const mapaInicial = (): EstadoMapeamento => ({
    escolhas: {},
    palavrasReceita: PALAVRAS_RECEITA_PADRAO.join(', '),
    palavrasEstorno: PALAVRAS_ESTORNO_PADRAO.join(', '),
  });
  const [mapa, setMapa] = useState<EstadoMapeamento>(mapaInicial);

  // Após "Escolher outra planilha", o foco volta ao campo do arquivo (o relatório some).
  const [focarArquivo, setFocarArquivo] = useState(false);
  function recomecar() {
    escolher(undefined);
    setMapa(mapaInicial());
    setFocarArquivo(true);
  }
  useEffect(() => {
    if (!focarArquivo) return;
    document.querySelector<HTMLInputElement>('input[type="file"]')?.focus();
    setFocarArquivo(false);
  }, [focarArquivo]);
  const enviando = useRef(false);

  /** O `CampoArquivo` já recusou o que não é .xlsx (e avisou); aqui só falta o limite de tamanho. */
  function escolher(f: File | null | undefined) {
    setLida(null);
    setPrevia(null);
    setResultado(null);
    setErro(null);
    const msg = f ? validarTamanho(f) : null;
    setErroArquivo(msg);
    setArquivo(f && !msg ? f : null);
  }

  async function ler() {
    setErro(null);
    if (!arquivo) {
      setErroArquivo((e) => e ?? T.selecioneArquivo);
      return;
    }
    try {
      const p = await previaMut.mutateAsync({ arquivo, mapeamento: paraMapeamento([], mapa) });
      setLida(p);
      setPrevia(null);
    } catch (e) {
      setErro(mensagemDoErro(e));
    }
  }

  async function verPrevia() {
    if (!arquivo || !lida) return;
    setErro(null);
    try {
      setPrevia(
        await previaMut.mutateAsync({ arquivo, mapeamento: paraMapeamento(lida.proprietarios, mapa) }),
      );
    } catch (e) {
      setErro(mensagemDoErro(e));
    }
  }

  async function importar() {
    if (!arquivo || !lida || enviando.current) return;
    enviando.current = true;
    setErro(null);
    try {
      const r = await importarMut.mutateAsync({
        arquivo,
        mapeamento: paraMapeamento(lida.proprietarios, mapa),
      });
      setResultado(r);
    } catch (e) {
      setErro(mensagemDoErro(e));
    } finally {
      enviando.current = false;
    }
  }

  const ocupado = previaMut.isPending || importarMut.isPending;
  const etapa = resultado ? 4 : previa ? 3 : lida ? 2 : 1;

  return (
    <section className="flex flex-col gap-6" aria-busy={ocupado}>
      <CabecalhoSubpagina
        titulo={T.titulo}
        voltarPara="/mais/configuracoes"
        rotuloVoltar={textos.paginas.configuracoes}
      />
      <Etapas atual={etapa} />
      {erro && <Aviso tom="erro">{erro}</Aviso>}

      {resultado ? (
        <section aria-labelledby="titulo-relatorio" className="flex flex-col gap-3">
          <TituloDoPasso id="titulo-relatorio">{T.relatorio}</TituloDoPasso>
          <Aviso tom="sucesso">{T.concluida(resultado.importados, resultado.jaImportados)}</Aviso>
          <Link to="/lancamentos/pendentes" className={LINK}>
            {textos.pendentes.titulo}
          </Link>
          <button type="button" className={BOTAO_SECUNDARIO} onClick={recomecar}>
            {T.voltar}
          </button>
        </section>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <CampoArquivo
              rotulo={T.arquivo}
              accept=".xlsx"
              mensagemTipoInvalido={T.extensaoInvalida}
              erro={erroArquivo ?? undefined}
              onArquivo={escolher}
            />
            <button type="button" className={BOTAO_PRIMARIO} disabled={ocupado} onClick={() => void ler()}>
              {previaMut.isPending && !lida ? T.lendo : T.ler}
            </button>
          </div>

          {lida && (
            <MapeamentoProprietarios
              proprietarios={lida.proprietarios}
              estado={mapa}
              aoMudar={(m) => {
                setMapa(m);
                setPrevia(null); // a prévia vale só para o mapeamento com que foi gerada
              }}
              aoEnviar={() => void verPrevia()}
              enviando={ocupado}
            />
          )}

          {previa && (
            <section aria-labelledby="titulo-previa" className="flex flex-col gap-4">
              <TituloDoPasso id="titulo-previa">{T.previa}</TituloDoPasso>
              <dl className="grid grid-cols-2 gap-2">
                {(
                  [
                    [T.lidas, previa.contagem.lidas],
                    [T.aImportar, previa.contagem.aImportar],
                    [T.jaImportadas, previa.contagem.jaImportadas],
                    [T.ignoradas, previa.contagem.ignoradas],
                    [T.pendencias, previa.contagem.pendencias],
                    [T.ambiguas, previa.contagem.ambiguas],
                  ] as const
                ).map(([rotulo, n]) => (
                  <div key={rotulo} className="rounded-2xl border border-linha p-2">
                    <dt className="text-sm">{rotulo}</dt>
                    <dd className="text-xl font-bold">{n}</dd>
                  </div>
                ))}
              </dl>
              {previa.problemas.length > 0 && (
                <div>
                  <h3 className="font-medium">{T.problemas}</h3>
                  <ul className="mt-2 list-disc pl-5 text-sm">
                    {previa.problemas.map((p) => (
                      <li key={`${p.aba}-${p.linha}-${p.motivo}`}>
                        {T.problema(p.aba, p.linha, T.motivos[p.motivo] ?? p.motivo)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <button
                type="button"
                className={BOTAO_PRIMARIO}
                disabled={ocupado || previa.contagem.aImportar === 0}
                onClick={() => void importar()}
              >
                {importarMut.isPending ? T.importando : T.importar}
              </button>
            </section>
          )}
        </>
      )}
    </section>
  );
}
