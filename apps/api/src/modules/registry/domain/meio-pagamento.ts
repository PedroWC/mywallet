import { DiaDoMes, falha, ok, type Result } from '../../../shared-kernel';
import { meioCreditoSemDias } from './erros';
import { validarNome } from './nome';

export type TipoMeio = 'CREDITO' | 'DEBITO' | 'PIX' | 'DINHEIRO' | 'OUTRO';
export type Emissor = 'C6' | 'PICPAY' | 'MERCADO_PAGO' | 'GENERICO';

export interface MeioPagamento {
  id: number;
  nome: string;
  tipo: TipoMeio;
  diaFechamento: number | null;
  diaVencimento: number | null;
  emissor: Emissor | null;
  ativo: boolean;
}

export type DadosMeio = Omit<MeioPagamento, 'id' | 'ativo'>;

/** RN-CAD-02: crédito exige fechamento e vencimento (1..31); os demais tipos não têm dias nem emissor. */
export function validarMeio(e: DadosMeio): Result<DadosMeio> {
  const nome = validarNome(e.nome);
  if (!nome.ok) return nome;

  if (e.tipo !== 'CREDITO') {
    return ok({ nome: nome.valor, tipo: e.tipo, diaFechamento: null, diaVencimento: null, emissor: null });
  }

  const invalidos: string[] = [];
  const fech = e.diaFechamento === null ? null : DiaDoMes.de(e.diaFechamento);
  const venc = e.diaVencimento === null ? null : DiaDoMes.de(e.diaVencimento);
  if (!fech?.ok) invalidos.push('diaFechamento');
  if (!venc?.ok) invalidos.push('diaVencimento');
  if (invalidos.length > 0) return falha(meioCreditoSemDias(invalidos));

  return ok({
    nome: nome.valor,
    tipo: 'CREDITO',
    diaFechamento: e.diaFechamento,
    diaVencimento: e.diaVencimento,
    emissor: e.emissor ?? 'GENERICO',
  });
}
