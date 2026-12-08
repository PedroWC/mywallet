import type { OnboardingFinanceiro } from '../../../application/onboarding';
import type { Conexao } from '../../../infra/oracle/conexao';
import { garantirOnboarding } from '../application/garantir-onboarding';
import { criarRepositoriosRegistry } from './repositorios-oracle';

export class OnboardingOracle implements OnboardingFinanceiro<Conexao> {
  garantir(cx: Conexao, usuarioId: number, nome: string): Promise<{ criado: boolean }> {
    return garantirOnboarding(criarRepositoriosRegistry(cx, usuarioId), nome);
  }
}
