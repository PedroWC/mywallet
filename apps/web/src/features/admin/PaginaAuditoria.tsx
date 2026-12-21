import { useState } from 'react';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { BOTAO_SECUNDARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { formatarDataHora } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { TAMANHO_PAGINA_AUDITORIA, useAuditoria } from './api';

export function PaginaAuditoria() {
  const [pagina, setPagina] = useState(1);
  const consulta = useAuditoria(pagina);
  const total = consulta.data?.total ?? 0;
  const ultima = Math.max(1, Math.ceil(total / TAMANHO_PAGINA_AUDITORIA));
  return (
    <section className="flex flex-col gap-4">
      <CabecalhoSubpagina
        titulo={textos.admin.auditoria}
        voltarPara="/mais/admin"
        rotuloVoltar={textos.admin.titulo}
      />
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: textos.admin.semEventos }}>
        <ul className="flex flex-col gap-3">
          {consulta.data?.itens.map((e) => (
            <li key={e.id} className="rounded-2xl border border-linha p-3 text-sm">
              <p className="font-medium">{textos.admin.acoes[e.acao] ?? e.acao}</p>
              <p>{formatarDataHora(e.criadoEm)}</p>
              {e.ator && <p>{e.ator.nome || textos.admin.usuarioExcluido}</p>}
              {e.alvo && (e.alvo.nome || e.acao !== 'USUARIO_EXCLUIDO') && (
                <p>{e.alvo.nome || textos.admin.usuarioExcluido}</p>
              )}
              {e.ip && <p>{e.ip}</p>}
            </li>
          ))}
        </ul>
      </EstadoConsulta>
      <nav aria-label={textos.admin.auditoria} className="flex items-center justify-between gap-2">
        <button
          type="button"
          className={BOTAO_SECUNDARIO}
          disabled={pagina <= 1}
          onClick={() => setPagina((p) => p - 1)}
        >
          {textos.admin.anterior}
        </button>
        <span className="text-sm">{textos.admin.pagina(pagina, ultima)}</span>
        <button
          type="button"
          className={BOTAO_SECUNDARIO}
          disabled={!consulta.data || pagina >= ultima}
          onClick={() => setPagina((p) => p + 1)}
        >
          {textos.admin.proxima}
        </button>
      </nav>
    </section>
  );
}
