import type { DataCivil } from '../../../shared-kernel';
import type { Vencimento } from './vencimentos';

/** O nome é da pessoa e vai ao corpo: numa linha só, para não mudar o formato da mensagem. */
const emUmaLinha = (nome: string) => nome.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim();

const dataBr = (d: DataCivil) => d.split('-').reverse().join('/');

/** Só nome e data: nunca valor nem estabelecimento (RN-LEM-07). O assunto é fixo, sem dado da pessoa. */
export function textoDoLembrete(
  itens: readonly Vencimento[],
  appUrl: string,
): { assunto: string; texto: string } {
  const linhas = [...itens]
    .sort((a, b) => a.venceEm.localeCompare(b.venceEm) || a.nome.localeCompare(b.nome, 'pt-BR'))
    .map((v) => `- ${v.tipo === 'FATURA' ? 'Fatura ' : ''}${emUmaLinha(v.nome)}: ${dataBr(v.venceEm)}`);
  return {
    assunto: 'Vencimentos dos próximos dias',
    texto: `Olá!

Vence nos próximos dias:
${linhas.join('\n')}

Veja os detalhes no app: ${appUrl}
Para parar de receber: ${new URL('/mais/configuracoes', appUrl)}
`,
  };
}
