import { ErroDeNegocio } from '../../../shared-kernel';

export const credenciaisInvalidas = () =>
  new ErroDeNegocio('NAO_AUTENTICADO', 'CREDENCIAIS_INVALIDAS', 'E-mail ou senha inválidos.');

export const contaSuspensa = () =>
  new ErroDeNegocio('PROIBIDO', 'CONTA_SUSPENSA', 'Acesso suspenso. Fale com o administrador.');

export function loginBloqueado(segundos: number): ErroDeNegocio {
  const mm = String(Math.floor(segundos / 60)).padStart(2, '0');
  const ss = String(segundos % 60).padStart(2, '0');
  return new ErroDeNegocio(
    'BLOQUEADO',
    'LOGIN_BLOQUEADO_TEMPORARIAMENTE',
    `Muitas tentativas. Tente de novo em ${mm}:${ss}.`,
    { segundosRestantes: segundos },
  );
}

export const sessaoInvalida = () =>
  new ErroDeNegocio('NAO_AUTENTICADO', 'SESSAO_INVALIDA', 'Sua sessão expirou. Entre de novo.');

export const senhaAtualIncorreta = () =>
  new ErroDeNegocio('VALIDACAO', 'SENHA_ATUAL_INCORRETA', 'Senha atual incorreta.', {
    erros: [{ campo: 'senhaAtual', mensagem: 'Senha atual incorreta.' }],
  });

export const senhaIncorreta = () =>
  new ErroDeNegocio('VALIDACAO', 'SENHA_INCORRETA', 'Senha incorreta.', {
    erros: [{ campo: 'senha', mensagem: 'Senha incorreta.' }],
  });

export const linkInvalido = () =>
  new ErroDeNegocio('NAO_ENCONTRADO', 'LINK_INVALIDO', 'Este link é inválido, expirou ou já foi usado.');

export const conviteInvalido = () =>
  new ErroDeNegocio(
    'NAO_ENCONTRADO',
    'CONVITE_INVALIDO',
    'Este convite é inválido, expirou, foi revogado ou já foi usado.',
  );

export const emailJaCadastrado = () =>
  new ErroDeNegocio('CONFLITO', 'EMAIL_JA_CADASTRADO', 'Já existe uma conta com este e-mail.');

export const convitePendenteExistente = () =>
  new ErroDeNegocio(
    'CONFLITO',
    'CONVITE_PENDENTE_EXISTENTE',
    'Já existe um convite pendente para este e-mail. Reemita-o se precisar de um novo link.',
  );

export const conviteNaoPendente = () =>
  new ErroDeNegocio('REGRA', 'CONVITE_NAO_PENDENTE', 'Só convites pendentes podem ser revogados.');

export const conviteJaAceito = () =>
  new ErroDeNegocio('REGRA', 'CONVITE_JA_ACEITO', 'Este convite já foi aceito.');

export const ultimoAdmin = () =>
  new ErroDeNegocio('REGRA', 'ULTIMO_ADMIN', 'O sistema precisa de ao menos um administrador ativo.');

export const adminJaExiste = () =>
  new ErroDeNegocio('REGRA', 'ADMIN_JA_EXISTE', 'Já existe um administrador. Use --forcar para criar outro.');

export const confirmacaoInvalida = () =>
  new ErroDeNegocio('VALIDACAO', 'CONFIRMACAO_INVALIDA', 'O e-mail digitado não confere.', {
    erros: [{ campo: 'email', mensagem: 'O e-mail digitado não confere.' }],
  });
