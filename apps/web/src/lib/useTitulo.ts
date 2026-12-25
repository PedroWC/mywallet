import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const TITULOS: Array<[prefixo: string, titulo: string]> = [
  ['/entrar', 'Entrar'],
  ['/esqueci-senha', 'Esqueci a senha'],
  ['/redefinir-senha', 'Redefinir senha'],
  ['/convite', 'Aceitar convite'],
  ['/cadastro', 'Criar conta'],
  ['/confirmar-cadastro', 'Confirmar cadastro'],
  ['/termos', 'Termos de uso'],
  ['/privacidade', 'Política de privacidade'],
  ['/planos', 'Planos'],
  ['/mes', 'Mês'],
  ['/lancamentos/pendentes', 'Pendentes'],
  ['/lancamentos', 'Lançamentos'],
  ['/faturas/importar', 'Importar fatura'],
  ['/faturas', 'Faturas'],
  ['/mais/cadastros', 'Cadastros'],
  ['/mais/etiquetas', 'Etiquetas'],
  ['/mais/fixos', 'Fixos'],
  ['/mais/parcelas', 'Parcelas'],
  ['/mais/a-receber', 'A receber'],
  ['/mais/reserva', 'Reserva'],
  ['/mais/veiculo', 'Veículo'],
  ['/mais/anual', 'Visão anual'],
  ['/mais/plano', 'Meu plano'],
  ['/mais/configuracoes/preferencias', 'Preferências'],
  ['/mais/configuracoes/meus-dados', 'Meus dados'],
  ['/mais/configuracoes/senha', 'Senha'],
  ['/mais/configuracoes/sessoes', 'Sessões'],
  ['/mais/configuracoes/agentes', 'Acesso para agentes'],
  ['/mais/configuracoes/importar', 'Importar planilha'],
  ['/mais/configuracoes', 'Configurações'],
  ['/mais/admin/usuarios', 'Usuários'],
  ['/mais/admin/convites', 'Convites'],
  ['/mais/admin/cadastro', 'Cadastro público'],
  ['/mais/admin/planos', 'Planos do serviço'],
  ['/mais/admin/cobranca', 'Cobrança'],
  ['/mais/admin/metricas', 'Métricas'],
  ['/mais/admin/auditoria', 'Auditoria'],
  ['/mais/admin', 'Administração'],
  ['/mais', 'Mais'],
];

/** Título do documento por rota: quem usa leitor de tela percebe a troca de tela (WCAG 2.4.2). */
export function tituloDaRota(caminho: string): string {
  const achado = TITULOS.find(([prefixo]) => caminho === prefixo || caminho.startsWith(`${prefixo}/`));
  return achado ? `${achado[1]} · Extrato` : 'Extrato';
}

export function useTituloDaRota(): void {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = tituloDaRota(pathname);
  }, [pathname]);
}
