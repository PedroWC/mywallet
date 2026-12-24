import {
  type ConfiguracaoCadastroDto,
  configurarCadastroSchema,
  type EntradaListaDeEsperaDto,
  type LiberacaoListaDeEsperaDto,
  LOTE_MAXIMO_LISTA_DE_ESPERA,
} from '@extrato/shared';
import { type FormEvent, useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, SUPERFICIE } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { SeletorDeOpcoes } from '../../components/SeletorDeOpcoes';
import { mensagemDoErro } from '../../lib/erros';
import { formatarDataHora } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useConfiguracaoCadastro, useConfigurarCadastro, useLiberarLista, useListaDeEspera } from './api';
import { LinkCopiavel } from './LinkCopiavel';

const T = textos.adminCadastro;
const MODOS = (['FECHADO', 'LISTA_DE_ESPERA', 'ABERTO'] as const).map((id) => ({ id, rotulo: T.modos[id] }));

function FormularioModo({ config }: { config: ConfiguracaoCadastroDto }) {
  const salvar = useConfigurarCadastro();
  const [modo, setModo] = useState(config.modo);
  const [teto, setTeto] = useState(config.limiteUsuarios === null ? '' : String(config.limiteUsuarios));
  const [erroTeto, setErroTeto] = useState<string>();
  const faltas =
    modo === 'ABERTO' ? config.faltas.aberto : modo === 'LISTA_DE_ESPERA' ? config.faltas.listaDeEspera : [];

  function enviar(ev: FormEvent) {
    ev.preventDefault();
    const r = configurarCadastroSchema.safeParse({
      modo,
      limiteUsuarios: teto.trim() === '' ? null : Number(teto),
    });
    setErroTeto(r.success ? undefined : r.error.issues[0]?.message);
    if (r.success) salvar.mutate(r.data);
  }

  return (
    <form noValidate onSubmit={enviar} className={`${SUPERFICIE} flex flex-col gap-4 p-4`}>
      <p>
        {T.contas(config.contas)} · {T.aguardando(config.aguardando)}
      </p>
      {config.modoEfetivo !== config.modo && (
        <Aviso tom="info">{T.modoEfetivo(T.modos[config.modoEfetivo])}</Aviso>
      )}
      <SeletorDeOpcoes rotulo={T.modo} opcoes={MODOS} valor={modo} onChange={(m) => setModo(m)} />
      <p className="text-sm text-texto-2">{T.ajudaModo[modo]}</p>
      {faltas.length > 0 && (
        <div>
          <p className="font-medium">{T.falta}</p>
          <ul className="list-disc pl-5">
            {faltas.map((f) => (
              <li key={f}>{T.faltas[f]}</li>
            ))}
          </ul>
        </div>
      )}
      <CampoTexto
        rotulo={T.teto}
        type="number"
        inputMode="numeric"
        min={1}
        value={teto}
        onChange={(ev) => setTeto(ev.target.value)}
        erro={erroTeto}
      />
      <p className="text-sm text-texto-2">{T.ajudaTeto}</p>
      {salvar.isError && <Aviso tom="erro">{mensagemDoErro(salvar.error)}</Aviso>}
      {salvar.isSuccess && <Aviso tom="sucesso">{T.salvo}</Aviso>}
      <button type="submit" className={BOTAO_PRIMARIO} disabled={salvar.isPending}>
        {T.salvar}
      </button>
    </form>
  );
}

function Liberados({ resultado }: { resultado: LiberacaoListaDeEsperaDto }) {
  return (
    <section aria-label={T.liberados} className="flex flex-col gap-3">
      <Aviso tom="sucesso">{T.resultado(resultado.convites.length, resultado.semConvite)}</Aviso>
      <ul className="flex flex-col gap-3">
        {resultado.convites.map((c) => (
          <li key={c.link} className={`${SUPERFICIE} flex flex-col gap-2 p-3`}>
            <p className="break-all font-medium">{c.email}</p>
            <LinkCopiavel link={c.link} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Fila({
  itens,
  liberar,
}: {
  itens: EntradaListaDeEsperaDto[];
  liberar: ReturnType<typeof useLiberarLista>;
}) {
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const cheio = escolhidos.length >= LOTE_MAXIMO_LISTA_DE_ESPERA;
  const alternar = (id: string, marcado: boolean) =>
    setEscolhidos((e) => (marcado ? [...e, id] : e.filter((x) => x !== id)));

  return (
    <div className="flex flex-col gap-3">
      {liberar.isError && <Aviso tom="erro">{mensagemDoErro(liberar.error)}</Aviso>}
      <ul className={`${SUPERFICIE} divide-y divide-linha`}>
        {itens.map((i) => {
          const marcado = escolhidos.includes(i.id);
          return (
            <li key={i.id}>
              <label className="flex min-h-11 items-center gap-3 px-4 py-2">
                <input
                  type="checkbox"
                  className="size-5 shrink-0"
                  checked={marcado}
                  disabled={!marcado && cheio}
                  onChange={(ev) => alternar(i.id, ev.target.checked)}
                />
                <span className="flex min-w-0 flex-col">
                  <span className="break-all">{i.email}</span>
                  <span className="text-sm text-texto-2">{formatarDataHora(i.criadoEm)}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className={BOTAO_PRIMARIO}
        disabled={escolhidos.length === 0 || liberar.isPending}
        onClick={() => liberar.mutate(escolhidos, { onSuccess: () => setEscolhidos([]) })}
      >
        {T.liberar}
      </button>
    </div>
  );
}

/** A2 e A3: abre, fecha e limita o cadastro público, e libera convites para quem espera. */
export function PaginaCadastro() {
  const config = useConfiguracaoCadastro();
  const lista = useListaDeEspera();
  // Aqui, e não na `Fila`: liberar o último esvazia a lista, e os links não podem sumir junto.
  const liberar = useLiberarLista();
  return (
    <section className="flex flex-col gap-4">
      <CabecalhoSubpagina titulo={T.titulo} voltarPara="/mais/admin" rotuloVoltar={textos.admin.titulo} />
      <EstadoConsulta consulta={config} vazio={{ mensagem: textos.estado.vazio }}>
        {config.data && <FormularioModo config={config.data} />}
      </EstadoConsulta>
      <h2 className="text-xl font-bold">{T.lista}</h2>
      <p className="text-sm text-texto-2">{T.ajudaLista}</p>
      {liberar.isSuccess && <Liberados resultado={liberar.data} />}
      <EstadoConsulta consulta={lista} vazio={{ mensagem: T.listaVazia }}>
        {lista.data && <Fila itens={lista.data.itens} liberar={liberar} />}
      </EstadoConsulta>
    </section>
  );
}
