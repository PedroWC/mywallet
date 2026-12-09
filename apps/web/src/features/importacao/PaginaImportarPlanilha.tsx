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
    <h2 id={id} ref={ref} tabIndex={-1} className="text-lg font-semibold">
      {children}
    </h2>
  );
}

function validarArquivo(f: File): string | null {
  if (!f.name.toLowerCase().endsWith('.xlsx')) return T.extensaoInvalida;
  if (f.size > TAMANHO_MAXIMO_PLANILHA) return T.grande;
  return null;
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
    document.getElementById('imp-arquivo')?.focus();
    setFocarArquivo(false);
  }, [focarArquivo]);
  const enviando = useRef(false);

  function escolher(f: File | undefined) {
    setLida(null);
    setPrevia(null);
    setResultado(null);
    setErro(null);
    const msg = f ? validarArquivo(f) : null;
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
  const idErroArquivo = 'imp-arquivo-erro';

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-xl font-semibold">{T.titulo}</h1>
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
            <label htmlFor="imp-arquivo" className="text-sm font-medium">
              {T.arquivo}
            </label>
            <input
              id="imp-arquivo"
              type="file"
              accept=".xlsx"
              aria-invalid={erroArquivo ? true : undefined}
              aria-describedby={erroArquivo ? idErroArquivo : undefined}
              onChange={(ev) => escolher(ev.target.files?.[0])}
              className="min-h-11 text-base"
            />
            {erroArquivo && (
              <p id={idErroArquivo} className="text-sm text-red-700 dark:text-red-400">
                {erroArquivo}
              </p>
            )}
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
                  <div key={rotulo} className="rounded-md border border-slate-300 p-2">
                    <dt className="text-sm">{rotulo}</dt>
                    <dd className="text-lg font-semibold">{n}</dd>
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
