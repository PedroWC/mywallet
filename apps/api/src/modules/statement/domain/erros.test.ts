import { describe, expect, test } from 'bun:test';
import * as e from './erros';

describe('erros do statement', () => {
  test('códigos, tipos e mensagens literais', () => {
    const casos: [ReturnType<(typeof e)[keyof typeof e]>, string, string, string][] = [
      [
        e.faturaJaImportada(1, '10/01/2027'),
        'CONFLITO',
        'FATURA_JA_IMPORTADA',
        'Este PDF já foi importado em 10/01/2027.',
      ],
      [
        e.faturaExistente(1),
        'CONFLITO',
        'FATURA_EXISTENTE',
        'Já existe uma fatura deste cartão neste mês. Deseja substituir os itens?',
      ],
      [
        e.faturaJaFechada(),
        'CONFLITO',
        'FATURA_JA_FECHADA',
        'Esta fatura está fechada. Reabra para alterar.',
      ],
      [e.faturaNaoFechada(), 'CONFLITO', 'FATURA_NAO_FECHADA', 'Esta fatura não está fechada.'],
      [
        e.faturaNaoReconhecida(),
        'REGRA',
        'FATURA_NAO_RECONHECIDA',
        'Não foi possível ler os itens desta fatura. Nada foi enviado a terceiros.',
      ],
      [
        e.faturaComPendencias([]),
        'CONFLITO',
        'FATURA_COM_PENDENCIAS',
        'Resolva os itens pendentes antes de fechar.',
      ],
      [
        e.notaFechamentoObrigatoria(),
        'VALIDACAO',
        'NOTA_FECHAMENTO_OBRIGATORIA',
        'Explique a diferença na nota de fechamento.',
      ],
      [e.pdfInvalido(), 'REGRA', 'PDF_INVALIDO', 'Envie um arquivo PDF válido.'],
      [
        e.pdfGrandeDemais(),
        'MUITO_GRANDE',
        'PDF_MUITO_GRANDE',
        'O PDF pode ter no máximo 10 MB e 50 páginas.',
      ],
      [e.pdfComSenha(), 'REGRA', 'PDF_COM_SENHA', 'Este PDF tem senha. Informe a senha para continuar.'],
      [e.senhaPdfIncorreta(), 'REGRA', 'SENHA_PDF_INCORRETA', 'Senha do PDF incorreta.'],
      [e.meioNaoECredito(), 'REGRA', 'MEIO_NAO_E_CREDITO', 'Escolha um cartão de crédito.'],
      [
        e.acaoInvalidaParaItem(),
        'CONFLITO',
        'ACAO_INVALIDA_PARA_ITEM',
        'Esta ação não vale para o item neste estado.',
      ],
      [
        e.lancamentoJaVinculado(),
        'CONFLITO',
        'LANCAMENTO_JA_VINCULADO',
        'Este lançamento já está vinculado a outro item.',
      ],
      [
        e.lancamentoIncompativel(),
        'REGRA',
        'LANCAMENTO_INCOMPATIVEL',
        'Escolha um lançamento deste cartão, desta fatura e do mesmo tipo.',
      ],
    ];
    for (const [erro, tipo, code, msg] of casos) {
      expect([erro.tipo, erro.code, erro.mensagem]).toEqual([tipo, code, msg]);
    }
  });
  test('detalhes', () => {
    expect(e.faturaExistente(7).detalhes).toEqual({ faturaId: 7 });
    expect(e.faturaJaImportada(7, 'x').detalhes).toEqual({ faturaId: 7 });
    expect(e.notaFechamentoObrigatoria().detalhes).toEqual({ erros: [{ campo: 'nota' }] });
    expect(e.senhaPdfIncorreta().detalhes).toEqual({ erros: [{ campo: 'senha' }] });
    expect(e.faturaComPendencias([{ status: 'PENDENTE', quantidade: 2 }]).detalhes).toEqual({
      pendencias: [{ status: 'PENDENTE', quantidade: 2 }],
    });
  });
});
