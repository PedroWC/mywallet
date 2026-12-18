import { type CategoriaDto, type CategoriaForm, categoriaEntradaSchema } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT } from '../../components/classes';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { usePreferencias } from '../configuracoes/api';
import { type CategoriaEntrada, useSalvarCategoria } from './api';
import type { PropsForm } from './tipos';

const GRUPOS = ['NECESSIDADES', 'DESEJOS', 'POUPANCA_DIVIDAS'] as const;

export function FormCategoria({ item, aoConcluir }: PropsForm<CategoriaDto>) {
  const salvar = useSalvarCategoria();
  const modoOrcamento = usePreferencias().data?.modoOrcamento === true;
  const [mensagem, setMensagem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CategoriaForm, unknown, CategoriaEntrada>({
    resolver: zodResolver(categoriaEntradaSchema),
    defaultValues: {
      nome: item?.nome ?? '',
      grupoOrcamento: item?.grupoOrcamento ?? null,
      combustivel: item?.combustivel ?? false,
    },
  });

  async function enviar(dados: CategoriaEntrada) {
    setMensagem(null);
    // Sem o modo 50/30/20 o grupo nem existe na interface: preserva o valor atual.
    const corpo = modoOrcamento
      ? dados
      : { nome: dados.nome, grupoOrcamento: item?.grupoOrcamento ?? null, combustivel: dados.combustivel };
    try {
      await salvar.mutateAsync({ id: item?.id, corpo });
      aoConcluir();
    } catch (e) {
      if (!aplicarErrosDosCampos(e, setError, ['nome'])) setMensagem(mensagemDoErro(e));
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(enviar)} className="flex flex-col gap-3 py-2">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <CampoTexto rotulo={textos.cadastros.nome} erro={errors.nome?.message} {...register('nome')} />
      {modoOrcamento && (
        <div className="flex flex-col gap-1">
          <label htmlFor="cat-grupo" className="text-sm font-medium">
            {textos.cadastros.grupo}
          </label>
          <select
            id="cat-grupo"
            className={CLASSE_SELECT}
            {...register('grupoOrcamento', { setValueAs: (v) => (v === '' ? null : v) })}
          >
            <option value="">{textos.cadastros.grupos.nenhum}</option>
            {GRUPOS.map((g) => (
              <option key={g} value={g}>
                {textos.cadastros.grupos[g]}
              </option>
            ))}
          </select>
        </div>
      )}
      <label className="flex min-h-11 items-center gap-3 text-base">
        <input type="checkbox" className="size-5 accent-marca" {...register('combustivel')} />
        {textos.cadastros.categoriaCombustivel}
      </label>
      <div className="flex gap-2">
        <button type="submit" className={BOTAO_PRIMARIO} disabled={salvar.isPending}>
          {textos.cadastros.salvar}
        </button>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={aoConcluir}>
          {textos.cadastros.cancelar}
        </button>
      </div>
    </form>
  );
}
