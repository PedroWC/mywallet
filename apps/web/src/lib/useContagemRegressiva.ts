import { useCallback, useEffect, useState } from 'react';
import { textos } from './textos';

/**
 * Contagem a partir de um instante-limite: não deriva se a aba ficar em segundo plano.
 * Usada no bloqueio temporário (423) do login e da troca de senha.
 */
export function useContagemRegressiva() {
  const [limite, setLimite] = useState<number | null>(null);
  const [agora, setAgora] = useState(() => Date.now());

  const restante = limite === null ? 0 : Math.max(0, Math.ceil((limite - agora) / 1000));
  const bloqueado = restante > 0;

  useEffect(() => {
    if (limite === null) return;
    const id = setInterval(() => {
      const t = Date.now();
      setAgora(t);
      if (t >= limite) setLimite(null);
    }, 1000);
    return () => clearInterval(id);
  }, [limite]);

  const iniciar = useCallback((segundos: number) => {
    const t = Date.now();
    setAgora(t);
    setLimite(t + Math.max(1, Math.ceil(segundos)) * 1000);
  }, []);

  // O alerta é anunciado uma vez; o contador fica fora do anúncio.
  const [prefixo = '', sufixo = ''] = textos.auth.bloqueioTemporario('\u0000').split('\u0000');

  return { restante, bloqueado, iniciar, prefixo, sufixo };
}
