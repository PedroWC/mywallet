import { type CategoriaDto, type CategoriaForm, categoriaEntradaSchema } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { Interruptor } from '../../components/Interruptor';
import { SeletorDeOpcoes } from '../../components/SeletorDeOpcoes';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { usePreferencias } from '../configuracoes/api';
import { type CategoriaEntrada, useSalvarCategoria } from './api';
import type { PropsForm } from './tipos';

const GRUPOS = ['NECESSIDADES', 'DESEJOS', 'POUPANCA_DIVIDAS'] as const;

export function FormCategoria({ item, aoConcluir, idForm, aoPendente }: PropsForm<CategoriaDto>) {
  const salvar = useSalvarCategoria();
  const modoOrcamento = usePreferencias().data?.modoOrcamento === true;
  const [mensagem, setMensagem] = useState<string | null>(null);
  const pendente = salvar.isPending;
  useEffect(() => aoPendente?.(pendente), [aoPendente, pendente]);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    watch,
    formState: { errors },
  } = useForm<CategoriaForm, unknown, CategoriaEntrada>({
    resolver: zodResolver(categoriaEntradaSchema),
    defaultValues: {
      nome: item?.nome ?? '',
      grupoOrcamento: item?.grupoOrcamento ?? null,
      combustivel: item?.combustivel ?? false,
    },
  });

  const grupo = watch('grupoOrcamento');
  const combustivel = watch('combustivel') === true;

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
    <form id={idForm} noValidate onSubmit={handleSubmit(enviar)} className="flex flex-col gap-4">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <CampoTexto rotulo={textos.cadastros.nome} erro={errors.nome?.message} {...register('nome')} />
      {modoOrcamento && (
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">{textos.cadastros.grupo}</span>
          <SeletorDeOpcoes
            rotulo={textos.cadastros.grupo}
            opcoes={[
              { id: 'NENHUM', rotulo: textos.cadastros.grupos.nenhum },
              ...GRUPOS.map((g) => ({ id: g, rotulo: textos.cadastros.grupos[g] })),
            ]}
            valor={grupo ?? 'NENHUM'}
            onChange={(g) => setValue('grupoOrcamento', g === 'NENHUM' ? null : g)}
          />
        </div>
      )}
      <Interruptor
        rotulo={textos.cadastros.categoriaCombustivelTitulo}
        descricao={textos.cadastros.categoriaCombustivel}
        marcado={combustivel}
        onChange={(v) => setValue('combustivel', v)}
      />
    </form>
  );
}
