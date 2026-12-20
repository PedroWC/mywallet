import { GuardaDeCotaPostgres } from '../../src/infra/postgres/guarda-de-cota-postgres';
import { relogioDoSistema } from '../../src/shared-kernel';

/** Guarda real (ADR-18) para testes que montam `Deps*` à mão; usuário sem assinatura vale o plano padrão. */
export const guardaDeTeste = new GuardaDeCotaPostgres(relogioDoSistema());
