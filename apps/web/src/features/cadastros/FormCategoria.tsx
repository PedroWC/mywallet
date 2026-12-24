import {
  bufferDeCentavos,
  type CategoriaDto,
  type CategoriaForm,
  categoriaEntradaSchema,
  parseValorBRL,
  tetoCategoriaSchema,
} from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_SECUNDARIO } from '../../components/classes';
import { Interruptor } from '../../components/Interruptor';
import { SeletorDeOpcoes } from '../../components/SeletorDeOpcoes';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { formatarCompetenciaPorExtenso, hojeNoFuso } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { usePreferencias } from '../configuracoes/api';
import { type CategoriaEntrada, useDefinirTeto, useSalvarCategoria, useTetos } from './api';
import type { PropsForm } from './tipos';

const GRUPOS = ['NECESSIDADES', 'DESEJOS', 'POUPANCA_DIVIDAS'] as const;

/** Texto do campo de teto: em branco = sem teto; `erro` para o que não é um valor aceito (RN-TET-02). */
function lerTeto(texto: string): { valor: number | null } | { erro: string } {
  if (texto.trim() === '') return { valor: null };
  const valor = parseValorBRL(texto);
  if (valor === null) return { erro: textos.tetos.valorInvalido };
  const v = tetoCategoriaSchema.safeParse({ valor });
  return v.success ? v.data : { erro: v.error.issues[0]?.message ?? textos.tetos.valorInvalido };
}

export function FormCategoria({
  item,
  aoConcluir,
  aoCriarIncompleto,
  idForm,
  aoPendente,
}: PropsForm<CategoriaDto>) {
  const salvar = useSalvarCategoria();
  const definirTeto = useDefinirTeto();
  const preferencias = usePreferencias().data;
  const modoOrcamento = preferencias?.modoOrcamento === true;
  // RN-TET-01: desligado, o campo não existe e nada é consultado.
  const comTeto = preferencias?.tetoPorCategoria === true;
  const tetos = useTetos(comTeto && item !== null);
  const tetoAtual = tetos.data?.itens.find((t) => t.categoriaId === item?.id)?.valor ?? null;
  /** `null` = a pessoa não mexeu: o campo mostra o teto vigente e nada é enviado. */
  const [tetoDigitado, setTetoDigitado] = useState<string | null>(null);
  const [erroTeto, setErroTeto] = useState<string | null>(null);
  const campoTeto = useRef<HTMLInputElement>(null);
  /** Última versão gravada nesta folha: repetir o envio depois de falhar o teto não recria a categoria. */
  const gravada = useRef<{ dto: CategoriaDto; corpo: string } | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const pendente = salvar.isPending || definirTeto.isPending;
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

  /** Teto a enviar; `undefined` = nada mudou; `false` = valor inválido, já apontado no campo. */
  function tetoAEnviar(): number | null | undefined | false {
    setErroTeto(null);
    if (!comTeto || tetoDigitado === null) return undefined;
    const lido = lerTeto(tetoDigitado);
    if ('erro' in lido) {
      setErroTeto(lido.erro);
      return false;
    }
    const conhecido = item === null || tetos.isSuccess;
    return conhecido && lido.valor === tetoAtual ? undefined : lido.valor;
  }

  async function enviar(dados: CategoriaEntrada) {
    setMensagem(null);
    const teto = tetoAEnviar();
    if (teto === false) {
      campoTeto.current?.focus();
      return;
    }
    // Sem o modo 50/30/20 o grupo nem existe na interface: preserva o valor atual.
    const corpo = modoOrcamento
      ? dados
      : { nome: dados.nome, grupoOrcamento: item?.grupoOrcamento ?? null, combustivel: dados.combustivel };
    const texto = JSON.stringify(corpo);
    const nova = item === null && gravada.current === null;
    try {
      if (gravada.current?.corpo !== texto) {
        const dto = await salvar.mutateAsync({ id: gravada.current?.dto.id ?? item?.id, corpo });
        gravada.current = { dto, corpo: texto };
      }
    } catch (e) {
      if (!aplicarErrosDosCampos(e, setError, ['nome'])) setMensagem(mensagemDoErro(e));
      return;
    }
    const { dto } = gravada.current as { dto: CategoriaDto };
    if (teto !== undefined) {
      try {
        await definirTeto.mutateAsync({ categoriaId: dto.id, valor: teto });
      } catch {
        // A categoria já está gravada: diz o que falta e segue na edição dela.
        setMensagem(nova ? textos.tetos.categoriaCriadaSemTeto : textos.tetos.categoriaSalvaSemTeto);
        if (nova) aoCriarIncompleto(dto);
        return;
      }
    }
    aoConcluir();
  }

  return (
    <form
      id={idForm}
      noValidate
      onSubmit={handleSubmit(enviar, () => void tetoAEnviar())}
      className="flex flex-col gap-4"
    >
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
      {comTeto && item !== null && tetos.isError && tetoDigitado === null ? (
        <div className="flex flex-col items-start gap-2">
          <Aviso tom="erro">{textos.tetos.erroAoCarregar}</Aviso>
          <button type="button" className={BOTAO_SECUNDARIO} onClick={() => void tetos.refetch()}>
            {textos.estado.tentarDeNovo}
          </button>
        </div>
      ) : (
        comTeto && (
          <CampoTexto
            ref={campoTeto}
            rotulo={textos.tetos.campo}
            prefixo="R$"
            inputMode="decimal"
            autoComplete="off"
            className="font-mono"
            disabled={item !== null && tetos.isPending && tetoDigitado === null}
            value={tetoDigitado ?? (tetoAtual === null ? '' : bufferDeCentavos(tetoAtual))}
            onChange={(e) => setTetoDigitado(e.target.value)}
            erro={erroTeto ?? undefined}
            ajuda={textos.tetos.campoAjuda(
              formatarCompetenciaPorExtenso(hojeNoFuso(new Date(), preferencias.fuso).slice(0, 7)),
            )}
          />
        )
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
