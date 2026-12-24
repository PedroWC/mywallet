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

/** E1: aviso ao usuário quando o admin muda o plano ou a situação da conta. Sem valores nem dados financeiros. */
export function emailAssinaturaAlterada(plano: string, situacao: string): MensagemEmail {
  return {
    assunto: 'Seu plano no Extrato mudou',
    texto: [
      'Olá!',
      '',
      `O plano da sua conta no Extrato agora é ${plano} (${situacao}).`,
      'Os detalhes e os limites estão em Mais → Meu plano.',
    ].join('\n'),
  };
}

/** A1: link de confirmação do cadastro público. */
export function emailConfirmarCadastro(link: string): MensagemEmail {
  return {
    assunto: 'Confirme seu cadastro no Extrato',
    texto: [
      'Olá!',
      '',
      'Recebemos um pedido de cadastro no Extrato com este e-mail. Para criar a conta, abra o link abaixo e defina sua senha:',
      '',
      link,
      '',
      'O link vale por 24 horas e só pode ser usado uma vez.',
      'Se você não fez esse pedido, ignore este e-mail: nenhuma conta será criada.',
    ].join('\n'),
  };
}

/** A1 (RN-ABE-04): só quem já tem conta fica sabendo que ela existe. */
export function emailCadastroJaExistente(appUrl: string): MensagemEmail {
  return {
    assunto: 'Você já tem uma conta no Extrato',
    texto: [
      'Olá!',
      '',
      'Recebemos um pedido de cadastro no Extrato com este e-mail, mas ele já tem uma conta. Nada mudou nela.',
      '',
      `Para entrar, abra ${appUrl}/entrar. Se esqueceu a senha, use "Esqueci minha senha" nessa tela.`,
      'Se você não fez esse pedido, ignore este e-mail.',
    ].join('\n'),
  };
}
