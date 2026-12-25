import {
  aplicarCupomSchema,
  CODIGOS,
  contratarSchema,
  formatarBRL,
  type MeuPlanoDto,
  type PlanosPublicosDto,
} from '@extrato/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { CampoTexto } from '../../components/CampoTexto';
import { ConfirmarAcao } from '../../components/ConfirmarAcao';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT, LINK, SUPERFICIE } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { GrupoDeLista, LinhaDeLista } from '../../components/LinhaDeLista';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { formatarDiaDoInstante } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useControleSessao } from '../auth/ProvedorSessao';
import { LinksLegais } from '../cadastro/LinksLegais';
import {
  navegador,
  useAplicarCupom,
  useCancelarRenovacao,
  useConferirPagamento,
  useContratar,
  useDesistir,
  useMinhasCobrancas,
  usePlanosPublicos,
} from './api';

const T = textos.plano;
const C = textos.cobranca;
const DIA_MS = 86_400_000;
const RENOVACAO_ABRE_DIAS = 10;
const DIAS_PARA_DESISTIR = 7;

/** CA-X02: na volta da página de pagamento, ou com um Pix em aberto, mostra a espera e deixa conferir. */
export function AguardandoPagamento({ plano }: { plano: MeuPlanoDto }) {
  const [params] = useSearchParams();
  const voltou = params.get('retorno') === 'pagamento';
  const conferir = useConferirPagamento();
  const { mutate } = conferir;
  const jaConferiu = useRef(false);
  const cobrancas = useMinhasCobrancas();
  const link = cobrancas.data?.pages[0]?.itens.find((c) => c.status === 'PENDENTE' && c.link)?.link;

  useEffect(() => {
    if (!voltou || jaConferiu.current) return;
    jaConferiu.current = true;
    mutate(undefined);
  }, [voltou, mutate]);

  if (!voltou && !link && !conferir.data) return null;
  const semEspera = conferir.data?.aguardando === false && !link;
  if (semEspera) {
    const pago = plano.origem === 'PAGA' && !plano.emCarencia;
    return <Aviso tom={pago ? 'sucesso' : 'info'}>{pago ? T.confirmado : T.semPagamento}</Aviso>;
  }
  return (
    <div className="flex flex-col gap-2">
      <Aviso tom="info">
        <strong className="text-texto">{T.aguardando}</strong>
        <p>{T.aguardandoTexto}</p>
      </Aviso>
      {conferir.isError && <Aviso tom="erro">{mensagemDoErro(conferir.error)}</Aviso>}
      <div className="flex flex-wrap items-center gap-x-4">
        <button
          type="button"
          className={BOTAO_SECUNDARIO}
          disabled={conferir.isPending}
          onClick={() => mutate(undefined)}
        >
          {T.conferir}
        </button>
        {link && (
          <a href={link} className={LINK}>
            {T.voltarAoPagamento}
          </a>
        )}
      </div>
    </div>
  );
}

type Oferta = { id: string; nome: string; preco: number };

/** Assinatura no cartão que ainda existe no gateway, cobrando ou pausada. Sem o campo novo, vale o antigo. */
const temRenovacao = (p: MeuPlanoDto) => p.podeCancelarRenovacao || p.renovaSozinho;

/** O que esta conta pode contratar agora; o servidor confere tudo de novo (RN-COB-07, decisões 20 e 22). */
function ofertas(plano: MeuPlanoDto, venda: PlanosPublicosDto | undefined): Oferta[] {
  if (plano.status === 'SOMENTE_LEITURA' || plano.status === 'CANCELADA' || temRenovacao(plano)) return [];
  if (plano.origem === 'PAGA') {
    const abre = Date.parse(plano.pagoAte ?? '') - RENOVACAO_ABRE_DIAS * DIA_MS;
    // RN-COB-01: quem já paga renova o próprio plano mesmo com a venda desligada.
    const r = plano.renovacao;
    return r && Date.now() >= abre
      ? [{ id: r.planoId, nome: plano.plano.nome, preco: r.precoMensalCentavos }]
      : [];
  }
  if (!venda?.vendaAtiva) return [];
  const semLimite = Object.keys(plano.limites).length === 0;
  if (semLimite && plano.origem !== 'TESTE') return [];
  return venda.planos.flatMap((p) =>
    p.precoMensalCentavos === null ? [] : [{ id: p.id, nome: p.nome, preco: p.precoMensalCentavos }],
  );
}

type Meio = 'CARTAO' | 'PIX';

function Contratar({ plano, opcoes, meios }: { plano: MeuPlanoDto; opcoes: Oferta[]; meios: Meio[] }) {
  const contratar = useContratar();
  const sessao = useControleSessao();
  const [planoId, setPlanoId] = useState('');
  const [meioPedido, setMeio] = useState<Meio>('CARTAO');
  const meio = meios.includes(meioPedido) ? meioPedido : 'PIX';
  const [email, setEmail] = useState('');
  const [erroEmail, setErroEmail] = useState<string>();
  const escolhido = opcoes.find((p) => p.id === planoId) ?? (opcoes[0] as Oferta);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const lido = contratarSchema.required({ emailPagador: true }).shape.emailPagador.safeParse(email.trim());
    const emailRuim = meio === 'CARTAO' && !lido.success;
    setErroEmail(emailRuim ? lido.error?.issues[0]?.message : undefined);
    if (emailRuim) return;
    try {
      const { link } = await contratar.mutateAsync({
        planoId: Number(escolhido.id),
        meio,
        ...(meio === 'CARTAO' ? { emailPagador: email.trim() } : {}),
      });
      navegador.ir(link);
    } catch (erro) {
      // RN-COB-08: os termos mudaram com o app aberto; a sessão renovada mostra a tela de aceite.
      if (erro instanceof ErroApi && erro.code === CODIGOS.ACEITE_OBRIGATORIO) await sessao.renovar();
    }
  }

  const titulo = (plano.origem === 'PAGA' ? T.renovar : T.assinar)(escolhido.nome);
  return (
    <section aria-labelledby="titulo-contratar" className={`${SUPERFICIE} p-4`}>
      <form noValidate onSubmit={(e) => void enviar(e)} className="flex flex-col gap-3">
        <h2 id="titulo-contratar" className="text-xl font-bold">
          {titulo}
        </h2>
        <p>{T.porMes(formatarBRL(escolhido.preco))}</p>
        {opcoes.length > 1 && (
          <div className="flex flex-col gap-1">
            <label htmlFor="contratar-plano" className="text-sm font-medium">
              {T.escolhaPlano}
            </label>
            <select
              id="contratar-plano"
              className={CLASSE_SELECT}
              value={escolhido.id}
              onChange={(e) => setPlanoId(e.target.value)}
            >
              {opcoes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </div>
        )}
        <fieldset className="flex flex-col">
          <legend className="text-sm font-medium">{T.comoPagar}</legend>
          {meios.map((m) => (
            <label key={m} className="flex min-h-11 items-center gap-3 py-1">
              <input
                type="radio"
                name="meio"
                className="size-5 shrink-0"
                checked={meio === m}
                onChange={() => setMeio(m)}
              />
              <span className="flex flex-col">
                <span className="font-medium">{C.meios[m]}</span>
                <span className="text-sm text-texto-2">{m === 'PIX' ? T.pixAjuda : T.cartaoAjuda}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {meio === 'CARTAO' && (
          <>
            <CampoTexto
              rotulo={T.emailPagador}
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              erro={erroEmail}
              onChange={(e) => setEmail(e.target.value)}
            />
            <p className="text-sm text-texto-2">{T.emailPagadorAjuda}</p>
          </>
        )}
        {(plano.origem === 'TESTE' || plano.origem === 'CORTESIA') && escolhido.nome !== plano.plano.nome && (
          <Aviso tom="info">{T.trocaPerdeDias}</Aviso>
        )}
        {contratar.isError && <Aviso tom="erro">{mensagemAoContratar(contratar.error, plano)}</Aviso>}
        <button type="submit" className={BOTAO_PRIMARIO} disabled={contratar.isPending}>
          {T.irPagar}
        </button>
        <p className="text-sm text-texto-2">
          {T.desistenciaResumo} {T.termosNaContratacao}
        </p>
        <LinksLegais />
      </form>
    </section>
  );
}

function mensagemAoContratar(e: unknown, plano: MeuPlanoDto): string {
  const code = e instanceof ErroApi ? e.code : null;
  // O 503 do gateway diz que nada foi cobrado: é o que a pessoa precisa saber (CA-G03).
  if (e instanceof ErroApi && code === CODIGOS.GATEWAY_INDISPONIVEL) return e.detail;
  if (code === CODIGOS.VENDA_INDISPONIVEL && plano.origem === 'PAGA' && plano.pagoAte) {
    return plano.emCarencia
      ? T.renovacaoIndisponivelNaCarencia
      : T.renovacaoIndisponivel(formatarDiaDoInstante(plano.pagoAte));
  }
  return mensagemDoErro(e);
}

function Cupom() {
  const aplicar = useAplicarCupom();
  const { anunciar } = useAvisos();
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState<string>();

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const lido = aplicarCupomSchema.safeParse({ codigo });
    setErro(lido.success ? undefined : lido.error.issues[0]?.message);
    if (!lido.success) return;
    try {
      await aplicar.mutateAsync(lido.data);
      setCodigo('');
      anunciar(T.cupomAplicado);
    } catch {
      // O erro aparece no formulário (`aplicar.isError`).
    }
  }

  return (
    <section aria-labelledby="titulo-cupom" className={`${SUPERFICIE} p-4`}>
      <form noValidate onSubmit={(e) => void enviar(e)} className="flex flex-col gap-3">
        <h2 id="titulo-cupom" className="text-xl font-bold">
          {T.cupomTitulo}
        </h2>
        <CampoTexto
          rotulo={T.cupom}
          value={codigo}
          maxLength={30}
          autoCapitalize="characters"
          autoComplete="off"
          erro={erro}
          onChange={(e) => setCodigo(e.target.value)}
        />
        {aplicar.isError && <Aviso tom="erro">{mensagemDoErro(aplicar.error)}</Aviso>}
        <button type="submit" className={BOTAO_SECUNDARIO} disabled={aplicar.isPending}>
          {T.aplicarCupom}
        </button>
      </form>
    </section>
  );
}

/** Decisão 13: cancelar a renovação a qualquer hora; desistir com devolução até 7 dias do primeiro pagamento. */
function Encerrar({ plano, desistirAte }: { plano: MeuPlanoDto; desistirAte: Date | null }) {
  const cancelar = useCancelarRenovacao();
  const desistir = useDesistir();
  const { anunciar } = useAvisos();
  const [acao, setAcao] = useState<'cancelar' | 'desistir' | null>(null);
  const fim = plano.pagoAte ? formatarDiaDoInstante(plano.pagoAte) : null;
  const podeCancelar = temRenovacao(plano);
  // Sem período em vigor (cartão recusado) não há até quando usar; na carência, cancelar encerra o plano.
  let ajudaDoCancelar: string = T.cancelarSemPeriodo;
  if (plano.emCarencia) ajudaDoCancelar = T.cancelarNaCarencia;
  else if (fim) ajudaDoCancelar = T.cancelarAjuda(fim);
  if (!podeCancelar && !desistirAte) return null;

  if (acao) {
    const ehCancelar = acao === 'cancelar';
    return (
      <div className={`${SUPERFICIE} px-4 py-2`}>
        <ConfirmarAcao
          texto={ehCancelar ? T.cancelarPergunta : T.desistirPergunta}
          impacto={ehCancelar ? ajudaDoCancelar : T.desistirImpacto}
          rotuloConfirmar={ehCancelar ? T.cancelar : T.desistir}
          rotuloCancelar={T.manter}
          onCancelar={() => setAcao(null)}
          onConfirmar={async () => {
            await (ehCancelar ? cancelar : desistir).mutateAsync(undefined);
            anunciar(ehCancelar ? T.canceladaOk : T.desistiuOk);
            setAcao(null);
            return undefined;
          }}
        />
      </div>
    );
  }
  return (
    <GrupoDeLista titulo={T.assinatura}>
      {podeCancelar && (
        <LinhaDeLista
          titulo={T.cancelar}
          subtitulo={ajudaDoCancelar}
          subtituloInteiro
          onClick={() => setAcao('cancelar')}
        />
      )}
      {desistirAte && (
        <LinhaDeLista
          titulo={T.desistir}
          subtitulo={T.desistirAjuda(formatarDiaDoInstante(desistirAte.toISOString()))}
          subtituloInteiro
          onClick={() => setAcao('desistir')}
        />
      )}
    </GrupoDeLista>
  );
}

/** B4, C1, C4: contratar, cupom, histórico, cancelar e desistir. Sem venda e sem cobrança, nada aparece (CA-X03). */
export function AssinaturaDaConta({ plano }: { plano: MeuPlanoDto }) {
  const venda = usePlanosPublicos().data;
  const cobrancas = useMinhasCobrancas();
  const itens = cobrancas.data?.pages.flatMap((p) => p.itens) ?? [];
  const opcoes = ofertas(plano, venda);
  const meios: Meio[] = venda?.vendaAtiva ? ['CARTAO', 'PIX'] : ['PIX'];
  const pagas = itens.filter((c) => c.pagoEm !== null);
  // O prazo conta do primeiro pagamento da conta: com o histórico incompleto, ele já passou.
  const primeira = cobrancas.hasNextPage ? undefined : pagas.at(-1);
  const limite = primeira?.pagoEm
    ? new Date(Date.parse(primeira.pagoEm) + DIAS_PARA_DESISTIR * DIA_MS)
    : null;
  const temOQueDevolver = pagas.some((c) => c.status === 'PAGA' && c.meio !== 'MANUAL');
  const desistirAte = limite && temOQueDevolver && limite.getTime() > Date.now() ? limite : null;
  return (
    <>
      {opcoes.length > 0 && <Contratar plano={plano} opcoes={opcoes} meios={meios} />}
      {opcoes.length > 0 && venda?.diasTeste != null && plano.origem !== 'PAGA' && pagas.length === 0 && (
        <Cupom />
      )}
      {/* Quem nunca teve cobrança não vê a seção: com a venda desligada, nada no app fala de preço. */}
      {(cobrancas.isError || itens.length > 0) && (
        <EstadoConsulta consulta={cobrancas} vazio={{ mensagem: C.nenhuma }}>
          <GrupoDeLista titulo={T.cobrancas}>
            {itens.map((c) => (
              <LinhaDeLista
                key={c.id}
                titulo={`${c.plano} · ${C.meios[c.meio]}`}
                subtitulo={[
                  formatarDiaDoInstante(c.pagoEm ?? c.criadoEm),
                  C.status[c.status],
                  ...(c.periodoInicio && c.periodoFim
                    ? [C.periodo(formatarDiaDoInstante(c.periodoInicio), formatarDiaDoInstante(c.periodoFim))]
                    : []),
                ].join(' · ')}
                subtituloInteiro
                direita={formatarBRL(c.valorCentavos)}
              />
            ))}
          </GrupoDeLista>
          {cobrancas.hasNextPage && (
            <button
              type="button"
              className={BOTAO_SECUNDARIO}
              disabled={cobrancas.isFetchingNextPage}
              onClick={() => void cobrancas.fetchNextPage()}
            >
              {C.verMais}
            </button>
          )}
        </EstadoConsulta>
      )}
      <Encerrar plano={plano} desistirAte={desistirAte} />
    </>
  );
}
