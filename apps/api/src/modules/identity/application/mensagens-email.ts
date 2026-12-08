import { FUSO_PADRAO } from '../../../shared-kernel';

export interface MensagemEmail {
  assunto: string;
  texto: string;
}

const formatoDataHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: FUSO_PADRAO,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function emailConvite(link: string, expiraEm: Date): MensagemEmail {
  return {
    assunto: 'Convite para o Extrato',
    texto: [
      'Olá!',
      '',
      'Você foi convidado para usar o Extrato. Para criar sua conta, abra o link abaixo:',
      '',
      link,
      '',
      `O convite vale até ${formatoDataHora.format(expiraEm).replace(', ', ' às ')} e só pode ser usado uma vez.`,
    ].join('\n'),
  };
}

export function emailRedefinicao(link: string): MensagemEmail {
  return {
    assunto: 'Redefinição de senha do Extrato',
    texto: [
      'Olá!',
      '',
      'Recebemos um pedido para redefinir a sua senha do Extrato. Para criar uma nova senha, abra o link abaixo:',
      '',
      link,
      '',
      'O link vale por 1 hora e só pode ser usado uma vez.',
      'Se você não fez esse pedido, ignore este e-mail: sua senha continua a mesma.',
    ].join('\n'),
  };
}
