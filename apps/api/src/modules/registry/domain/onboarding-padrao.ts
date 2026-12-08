import type { GrupoOrcamento } from './categoria';
import type { TipoMeio } from './meio-pagamento';

export const NOME_CONTA_PROPRIA = 'Conta própria (Pix/débito)';
export const TIPO_CONTA_PROPRIA: TipoMeio = 'DEBITO';

export function nomeDoTitular(nomeUsuario: string): string {
  return nomeUsuario.trim().slice(0, 80);
}

export const CATEGORIAS_SUGERIDAS: readonly { nome: string; grupoOrcamento: GrupoOrcamento }[] = [
  { nome: 'Mercado', grupoOrcamento: 'NECESSIDADES' },
  { nome: 'Moradia', grupoOrcamento: 'NECESSIDADES' },
  { nome: 'Contas da casa', grupoOrcamento: 'NECESSIDADES' },
  { nome: 'Transporte', grupoOrcamento: 'NECESSIDADES' },
  { nome: 'Saúde', grupoOrcamento: 'NECESSIDADES' },
  { nome: 'Educação', grupoOrcamento: 'NECESSIDADES' },
  { nome: 'Restaurantes', grupoOrcamento: 'DESEJOS' },
  { nome: 'Lazer', grupoOrcamento: 'DESEJOS' },
  { nome: 'Compras', grupoOrcamento: 'DESEJOS' },
  { nome: 'Assinaturas', grupoOrcamento: 'DESEJOS' },
  { nome: 'Reserva', grupoOrcamento: 'POUPANCA_DIVIDAS' },
  { nome: 'Dívidas', grupoOrcamento: 'POUPANCA_DIVIDAS' },
];
