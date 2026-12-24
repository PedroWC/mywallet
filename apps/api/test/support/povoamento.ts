import { expect } from 'bun:test';
import type { AppHono } from '../../src/infra/http/app';
import { formularioDaFatura, pdfDeFatura } from './fatura';
import { formularioDaPlanilha, planilhaDaFixture } from './importacao';
import { pedirComo, RECURSOS_FINANCEIROS, type RequisicaoDeTeste, type UsuarioComToken } from './isolamento';
import { consultar, executar, obterBancoDeTeste } from './postgres';
import { errosDoApp, marcaDeErros } from './usuarios';

type App = AppHono;

const recurso = (nome: string) =>
  RECURSOS_FINANCEIROS.find((r) => r.nome === nome) as (typeof RECURSOS_FINANCEIROS)[number];

/** Requisição que falha mostrando os erros do app desde ela, se vier 500. */
export async function pedir(app: App, token: string, r: RequisicaoDeTeste): Promise<Response> {
  const antes = marcaDeErros();
  const res = await pedirComo(app, token, r);
  if (res.status === 500) {
    throw new Error(`500 em ${r.metodo} ${r.caminho}: ${errosDoApp(antes)}`);
  }
  return res;
}

export async function criado(app: App, token: string, r: RequisicaoDeTeste): Promise<number> {
  const res = await pedir(app, token, r);
  expect(res.status, `${r.metodo} ${r.caminho}`).toBe(201);
  return ((await res.json()) as { id: number }).id;
}

export type Povoado = {
  sufixo: string;
  responsavel: number;
  categoria: number;
  veiculo: number;
  simples: number;
  comReserva: number;
  etiqueta: number;
  recorrencia: number;
  parcelamento: number;
  fatura: number;
  acerto: number;
  hashPdf: string;
};

/** Povoa todas as seções do usuário (HU-27 #1). */
export async function povoar(app: App, u: UsuarioComToken): Promise<Povoado> {
  const { pool } = await obterBancoDeTeste();
  const sufixo = crypto.randomUUID().slice(0, 8);
  const token = u.token;
  const responsavel = await criado(app, token, {
    metodo: 'POST',
    caminho: '/responsaveis',
    corpo: { nome: `Resp ${sufixo}` },
  });
  const categoria = await criado(app, token, {
    metodo: 'POST',
    caminho: '/categorias',
    corpo: { nome: `Cat ${sufixo}` },
  });
  const veiculo = await criado(app, token, {
    metodo: 'POST',
    caminho: '/veiculos',
    corpo: { nome: `Carro ${sufixo}` },
  });
  const lancar = (extra: object) =>
    criado(app, token, {
      metodo: 'POST',
      caminho: '/lancamentos',
      corpo: {
        valor: 4321,
        estabelecimento: `Exporta ${sufixo}`,
        data: '2026-12-05',
        competencia: '2026-12',
        meioPagamentoId: u.meio,
        responsavelId: responsavel,
        categoriaId: categoria,
        ...extra,
      },
    });
  const simples = await lancar({});
  // Abastecimento por SQL direto até a F2 abrir o registro pela API.
  await executar(
    pool,
    `INSERT INTO abastecimento (lancamento_id, usuario_id, veiculo_id, odometro_km, preco_litro, litros, combustivel)
     VALUES (:lanc, :u, :v, 45000, 5.899, 33.904, 'GASOLINA')`,
    { lanc: simples, u: u.usuario.id, v: veiculo },
  );
  // #8: uma etiqueta ligada a um lançamento.
  const etiqueta = await criado(app, token, {
    metodo: 'POST',
    caminho: '/etiquetas',
    corpo: { nome: `Viagem ${sufixo}` },
  });
  const comReserva = await lancar({
    estabelecimento: `Reserva ${sufixo}`,
    pagoComReserva: true,
    etiquetaIds: [etiqueta],
  });
  // #10: um lançamento dividido entre o responsável criado e o titular.
  await lancar({
    estabelecimento: `Dividido ${sufixo}`,
    valor: 1001,
    divisao: [
      { responsavelId: responsavel, valor: 501 },
      { responsavelId: u.titular, valor: 500 },
    ],
  });
  const recorrencia = await recurso('recorrência').criar(app, token);
  const geracao = await pedir(app, token, {
    metodo: 'POST',
    caminho: '/recorrencias/geracao',
    corpo: { competencia: '2026-12' },
  });
  expect(geracao.status).toBe(200);
  const parcelamento = await recurso('parcelamento').criar(app, token);
  const meioCredito = await criado(app, token, {
    metodo: 'POST',
    caminho: '/meios-pagamento',
    corpo: { nome: `Crédito ${sufixo}`, tipo: 'CREDITO', diaFechamento: 31, diaVencimento: 7 },
  });
  const pdf = pdfDeFatura([`05/12 FATURA ${sufixo.toUpperCase()} 12,34`], '12,34', { idArquivo: sufixo });
  const resFatura = await pedir(app, token, {
    metodo: 'POST',
    caminho: '/faturas/importar',
    formulario: () => formularioDaFatura(pdf, { meioPagamentoId: meioCredito, competencia: '2026-12' }),
  });
  expect(resFatura.status).toBe(201);
  const fatura = ((await resFatura.json()) as { fatura: { id: number } }).fatura.id;
  const [linhaHash] = await consultar<{ HASH_ARQUIVO: string }>(
    pool,
    'SELECT hash_arquivo FROM fatura WHERE id = :id',
    { id: fatura },
  );
  const acerto = await recurso('acerto').criar(app, token);
  const meta = await pedir(app, token, {
    metodo: 'PUT',
    caminho: '/reserva/meta',
    corpo: { tipo: 'VALOR', valor: 50000 },
  });
  expect(meta.status).toBe(200);
  const teto = await pedir(app, token, {
    metodo: 'PUT',
    caminho: `/tetos/${categoria}`,
    corpo: { valor: 80000 },
  });
  expect(teto.status).toBe(200);
  return {
    sufixo,
    responsavel,
    categoria,
    veiculo,
    simples,
    comReserva,
    etiqueta,
    recorrencia,
    parcelamento,
    fatura,
    acerto,
    hashPdf: (linhaHash as { HASH_ARQUIVO: string }).HASH_ARQUIVO.trim(),
  };
}

/** Importa a planilha da fixture mapeando os proprietários para o meio e o titular do usuário. */
export async function importarPlanilha(app: App, u: UsuarioComToken): Promise<void> {
  const bytes = await planilhaDaFixture();
  const res = await pedir(app, u.token, {
    metodo: 'POST',
    caminho: '/importacoes/planilha',
    formulario: () =>
      formularioDaPlanilha(bytes, [
        { valor: 'C6', meioPagamentoId: u.meio, responsavelId: u.titular },
        { valor: 'Mãe', meioPagamentoId: u.meio, responsavelId: u.titular },
      ]),
  });
  expect(res.status).toBe(201);
}
