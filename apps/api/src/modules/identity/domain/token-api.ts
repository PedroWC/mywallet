import { ErroDeNegocio, falha, ok, type Result } from '../../../shared-kernel';

/** Escopos que um token de API pode ter. Cada um libera um conjunto fechado de rotas de `/agente`. */
export const ESCOPOS_TOKEN_API = ['lancamentos:criar', 'cadastros:ler'] as const;
export type EscopoTokenApi = (typeof ESCOPOS_TOKEN_API)[number];

/** Distingue o token de API do JWT já no cabeçalho `Authorization` (os dois são Bearer). */
export const PREFIXO_TOKEN_API = 'ext_';
export const VALIDADE_MAXIMA_DIAS_TOKEN_API = 365;

/** Quantos caracteres do início ficam visíveis na lista (prefixo + 8 do segredo). Não é segredo útil. */
const TAMANHO_PREFIXO_EXIBICAO = 12;
const DIA_MS = 86_400_000;

export interface TokenApi {
  readonly id: number;
  readonly usuarioId: number;
  readonly nome: string;
  readonly prefixo: string;
  readonly tokenHash: string;
  readonly escopos: readonly EscopoTokenApi[];
  readonly expiraEm: Date;
  readonly revogadoEm: Date | null;
  readonly ultimoUsoEm: Date | null;
  readonly criadoEm: Date;
}

export type StatusTokenApi = 'ATIVO' | 'REVOGADO' | 'EXPIRADO';

export function statusDoTokenApi(t: Pick<TokenApi, 'revogadoEm' | 'expiraEm'>, agora: Date): StatusTokenApi {
  if (t.revogadoEm !== null) return 'REVOGADO';
  if (agora.getTime() >= t.expiraEm.getTime()) return 'EXPIRADO';
  return 'ATIVO';
}

/** CA-16: validade obrigatória, inteira, de 1 a 365 dias. */
export function expiracaoDoTokenApi(agora: Date, dias: number): Result<Date> {
  if (!Number.isInteger(dias) || dias < 1 || dias > VALIDADE_MAXIMA_DIAS_TOKEN_API) {
    return falha(
      new ErroDeNegocio(
        'VALIDACAO',
        'TOKEN_API_VALIDADE_INVALIDA',
        `A validade deve ser de 1 a ${VALIDADE_MAXIMA_DIAS_TOKEN_API} dias.`,
        { erros: [{ campo: 'validadeDias', mensagem: 'Validade fora do permitido.' }] },
      ),
    );
  }
  return ok(new Date(agora.getTime() + dias * DIA_MS));
}

export const montarTokenApi = (segredo: string): string => `${PREFIXO_TOKEN_API}${segredo}`;

export const ehTokenApi = (bruto: string): boolean =>
  bruto.startsWith(PREFIXO_TOKEN_API) && bruto.length > PREFIXO_TOKEN_API.length;

export const prefixoDeExibicao = (token: string): string => token.slice(0, TAMANHO_PREFIXO_EXIBICAO);

export const temEscopo = (t: Pick<TokenApi, 'escopos'>, escopo: EscopoTokenApi): boolean =>
  t.escopos.includes(escopo);

export const escopoInsuficiente = () =>
  new ErroDeNegocio('PROIBIDO', 'ESCOPO_INSUFICIENTE', 'Este token não permite esta operação.');

/** RN-FUN-01: o token não foi revogado; volta a valer quando o plano incluir o recurso. */
export const tokenForaDoPlano = () =>
  new ErroDeNegocio(
    'PROIBIDO',
    'FUNCIONALIDADE_NAO_INCLUIDA',
    'O plano da conta não inclui o acesso por token.',
    {
      funcionalidade: 'tokenApi',
    },
  );
