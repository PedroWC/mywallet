import { CODIGOS, type ProblemaDto } from '@extrato/shared';
import { descartarCorpo, type Fetcher } from './fetcher';
import { relatarErro } from './relatar-erro';
import { textos } from './textos';

export class ErroApi extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: string;
  readonly erros: { campo: string; mensagem: string }[];
  readonly dados: ProblemaDto | null;
  /** Id da requisição no servidor (corpo problem+json ou `X-Request-Id`); liga o erro ao log. */
  readonly requestId: string | null;

  constructor(
    status: number,
    code: string,
    detail: string,
    erros: { campo: string; mensagem: string }[] = [],
    dados: ProblemaDto | null = null,
    requestId: string | null = null,
  ) {
    super(detail);
    this.name = 'ErroApi';
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.erros = erros;
    this.dados = dados;
    this.requestId = requestId;
  }
}

interface SessaoDoCliente {
  obter(): { status: string; accessToken?: string };
  renovar(): Promise<'renovada' | 'invalida' | 'indeterminada'>;
}

export interface OpcoesRequisicao {
  metodo?: string;
  corpo?: unknown;
  autenticado?: boolean;
  cabecalhos?: Record<string, string>;
}

export interface ClienteApi {
  requisitar<T>(caminho: string, opcoes?: OpcoesRequisicao): Promise<T>;
  /** Mesmo fluxo de token/renovação/erros de `requisitar`, mas devolve o corpo como arquivo. */
  baixar(caminho: string): Promise<{ blob: Blob; nomeArquivo: string | null }>;
}

/** Lê o nome do Content-Disposition (`filename*` tem prioridade); só o nome-base, limitado e sem controles. */
function nomeDoCabecalho(valor: string | null): string | null {
  if (!valor) return null;
  const estendido = /filename\*\s*=\s*(?:[\w-]+'[^']*')?("?)([^";]+)\1/i.exec(valor);
  const simples = /filename\s*=\s*(?:"([^"]*)"|([^";]+))/i.exec(valor);
  let nome = (estendido ? estendido[2] : (simples?.[1] ?? simples?.[2])) ?? '';
  try {
    if (estendido) nome = decodeURIComponent(nome);
  } catch {
    // mantém o valor cru
  }
  nome = (nome.trim().split(/[\\/]/).pop() ?? '')
    .split('')
    .filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127)
    .join('')
    .trim()
    .slice(0, 120);
  return nome && nome !== '.' && nome !== '..' ? nome : null;
}

/** Rotas anônimas ou de sessão: um 401 aqui é erro de credencial/link, nunca expiração do access token. */
const SEM_REFRESH = [
  /^\/auth\/(login|refresh|logout)$/,
  /^\/auth\/senha\/(esqueci|redefinir)(\/|$)/,
  /^\/convites\/[^/]+(\/aceitar)?$/,
];

const erroDeRede = () => new ErroApi(0, 'ERRO_DE_REDE', textos.estado.erro);

export function criarClienteApi(
  sessao: SessaoDoCliente,
  fetcher: Fetcher = (...a) => fetch(...a),
  base = '/api/v1',
): ClienteApi {
  function tokenAtual(): string | null {
    const s = sessao.obter();
    return s.status === 'autenticado' ? (s.accessToken ?? null) : null;
  }

  async function enviar(caminho: string, opcoes: OpcoesRequisicao, token: string | null) {
    const headers: Record<string, string> = { Accept: 'application/json', ...opcoes.cabecalhos };
    const multipart = opcoes.corpo instanceof FormData;
    // Em FormData o navegador define o Content-Type com o boundary.
    if (opcoes.corpo !== undefined && !multipart) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      return await fetcher(`${base}${caminho}`, {
        method: opcoes.metodo ?? 'GET',
        headers,
        credentials: 'same-origin',
        ...(opcoes.corpo === undefined
          ? {}
          : { body: opcoes.corpo instanceof FormData ? opcoes.corpo : JSON.stringify(opcoes.corpo) }),
      });
    } catch {
      throw erroDeRede();
    }
  }

  async function interpretar<T>(r: Response): Promise<T> {
    if (r.status === 204) return undefined as T;
    if (r.ok) {
      try {
        return (await r.json()) as T;
      } catch {
        throw erroDeRede();
      }
    }
    let problema: ProblemaDto | null = null;
    try {
      problema = (await r.json()) as ProblemaDto;
    } catch {
      problema = null;
    }
    const requestId = problema?.request_id ?? r.headers.get('X-Request-Id');
    // 5xx é falha nossa: relata só status, código e request_id (nunca o corpo; RNF-09).
    if (r.status >= 500) {
      relatarErro({
        origem: 'api',
        mensagem: `API ${r.status} ${problema?.code ?? 'ERRO_DESCONHECIDO'}`,
        requestId,
        statusHttp: r.status,
      });
    }
    if (!problema || typeof problema.code !== 'string') {
      throw new ErroApi(r.status, 'ERRO_DESCONHECIDO', textos.estado.erro, [], null, requestId);
    }
    throw new ErroApi(r.status, problema.code, problema.detail, problema.erros ?? [], problema, requestId);
  }

  async function executar(caminho: string, opcoes: OpcoesRequisicao): Promise<Response> {
    const autenticado = opcoes.autenticado ?? true;
    const caminhoSemQuery = caminho.split('?')[0] ?? caminho;
    const tentaRefresh = autenticado && !SEM_REFRESH.some((re) => re.test(caminhoSemQuery));
    const tokenEnviado = autenticado ? tokenAtual() : null;
    let r = await enviar(caminho, opcoes, tokenEnviado);
    if (r.status === 401 && tentaRefresh) {
      await descartarCorpo(r);
      // Se outra requisição já renovou enquanto esta estava em voo, só repete.
      const atual = tokenAtual();
      const renovacao = atual !== null && atual !== tokenEnviado ? 'renovada' : await sessao.renovar();
      if (renovacao === 'invalida') throw new ErroApi(401, CODIGOS.SESSAO_INVALIDA, textos.sessao.expirada);
      // Rede, 429 ou 5xx no refresh: a sessão segue; a requisição falha como erro genérico.
      if (renovacao === 'indeterminada') throw erroDeRede();
      r = await enviar(caminho, opcoes, tokenAtual());
    }
    return r;
  }

  return {
    async requisitar<T>(caminho: string, opcoes: OpcoesRequisicao = {}): Promise<T> {
      return interpretar<T>(await executar(caminho, opcoes));
    },
    async baixar(caminho: string) {
      const r = await executar(caminho, { cabecalhos: { Accept: '*/*' } });
      if (!r.ok) return interpretar<never>(r);
      try {
        return { blob: await r.blob(), nomeArquivo: nomeDoCabecalho(r.headers.get('Content-Disposition')) };
      } catch {
        throw erroDeRede();
      }
    },
  };
}
