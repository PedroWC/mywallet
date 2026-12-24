import type { EstadoCadastroDto } from '@extrato/shared';
import { useQuery } from '@tanstack/react-query';
import { useApi } from '../auth/ProvedorSessao';

/** Modo do cadastro, chave do captcha e versões vigentes dos textos legais (pública). */
export function useEstadoCadastro() {
  const api = useApi();
  return useQuery({
    queryKey: ['cadastro', 'estado'],
    queryFn: () => api.requisitar<EstadoCadastroDto>('/cadastro/estado', { autenticado: false }),
  });
}
