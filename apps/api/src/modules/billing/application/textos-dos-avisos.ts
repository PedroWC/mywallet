import type { AvisoDePrazo } from '../domain/avisos';

type TipoDeAviso = AvisoDePrazo | 'PAGAMENTO_CONFIRMADO' | 'PAGAMENTO_ESTORNADO' | 'PAGAMENTO_RECUSADO';

/** Sem valor nem dado de pagamento: o e-mail só avisa, e os detalhes ficam no app (RNF-09). */
const TEXTOS: Record<TipoDeAviso, (dia: string) => { assunto: string; corpo: string }> = {
  TESTE_ACABANDO: (dia) => ({
    assunto: 'Seu teste do Extrato termina em breve',
    corpo: `O teste do seu plano vai até ${dia}. Depois disso, sua conta volta ao plano Gratuito e nenhum dado é apagado. Para continuar com o plano, contrate em:`,
  }),
  PIX_A_VENCER_5: (dia) => ({
    assunto: 'Seu plano do Extrato vence em 5 dias',
    corpo: `Seu plano está pago até ${dia}. Para continuar, pague o próximo mês em:`,
  }),
  PIX_A_VENCER_1: (dia) => ({
    assunto: 'Seu plano do Extrato está para vencer',
    corpo: `Seu plano está pago até ${dia}. Para continuar, pague o próximo mês em:`,
  }),
  PAGAMENTO_VENCIDO: (dia) => ({
    assunto: 'Não recebemos o pagamento do seu plano',
    corpo: `Seu plano do Extrato venceu em ${dia}. Ele continua funcionando por mais alguns dias, para dar tempo de você pagar. Veja a situação em:`,
  }),
  PAGAMENTO_VENCIDO_5: (dia) => ({
    assunto: 'Seu plano do Extrato vai voltar ao Gratuito',
    corpo: `Seu plano venceu em ${dia} e ainda não recebemos o pagamento. Sem ele, sua conta volta ao plano Gratuito nos próximos dias. Nenhum dado é apagado. Para manter o plano, pague em:`,
  }),
  VOLTA_AO_GRATUITO: () => ({
    assunto: 'Sua conta voltou ao plano Gratuito',
    corpo:
      'Sua conta do Extrato voltou ao plano Gratuito. Todos os seus dados continuam lá, e você pode consultar e exportar tudo. Para contratar um plano, acesse:',
  }),
  PAGAMENTO_CONFIRMADO: () => ({
    assunto: 'Pagamento confirmado',
    corpo: 'Recebemos o pagamento do seu plano do Extrato. Obrigado! Veja até quando ele vale em:',
  }),
  PAGAMENTO_ESTORNADO: () => ({
    assunto: 'Um pagamento do seu plano foi devolvido',
    corpo:
      'Um pagamento do seu plano do Extrato foi devolvido ou contestado, e o período dele saiu do seu plano. Veja a situação em:',
  }),
  PAGAMENTO_RECUSADO: () => ({
    assunto: 'O pagamento do seu plano foi recusado',
    corpo:
      'O pagamento do seu plano do Extrato não foi aprovado. Confira o cartão no Mercado Pago ou escolha outra forma de pagar em:',
  }),
};

/** `tipo` pode trazer o id da cobrança depois de `:`, para cada pagamento ter o seu aviso. */
export function textoDoAviso(
  a: { tipo: string; referenteA: string },
  link: string,
): { assunto: string; texto: string } | null {
  const montar = TEXTOS[a.tipo.split(':')[0] as TipoDeAviso] as (typeof TEXTOS)[TipoDeAviso] | undefined;
  if (!montar) return null;
  const { assunto, corpo } = montar(a.referenteA.split('-').reverse().join('/'));
  return { assunto, texto: `Olá!\n\n${corpo}\n${link}\n` };
}
