import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DECLARACOES_DE_COTA } from './declaracoes-de-cota';

const RAIZ_MODULOS = join(import.meta.dir, '..', 'modules');

/** Todas as classes que estendem `CasoDeUsoFinanceiro`, com o texto do arquivo. */
function casosDeUsoFinanceiros(): Map<string, string> {
  const achados = new Map<string, string>();
  for (const modulo of readdirSync(RAIZ_MODULOS)) {
    const pasta = join(RAIZ_MODULOS, modulo, 'application');
    let arquivos: string[];
    try {
      arquivos = readdirSync(pasta);
    } catch {
      continue;
    }
    for (const arquivo of arquivos.filter((a) => a.endsWith('.ts') && !a.endsWith('.test.ts'))) {
      const texto = readFileSync(join(pasta, arquivo), 'utf8');
      for (const m of texto.matchAll(/class (\w+)(?:<[^>]*>)?\s+extends CasoDeUsoFinanceiro/g)) {
        achados.set(m[1] as string, texto);
      }
    }
  }
  return achados;
}

describe('T2-O4 CA-P04: toda classe financeira declara a sua relação com a cota (RN-PLA-02)', () => {
  const casos = casosDeUsoFinanceiros();

  test('a varredura encontra os casos de uso financeiros', () => {
    expect(casos.size).toBeGreaterThan(50);
  });

  test('toda classe tem declaração (caso novo sem entrada quebra a CI)', () => {
    const sem = [...casos.keys()].filter((nome) => !(nome in DECLARACOES_DE_COTA));
    expect(sem).toEqual([]);
  });

  test('não há declaração sobrando para classe que não existe mais', () => {
    const sobras = Object.keys(DECLARACOES_DE_COTA).filter((nome) => !casos.has(nome));
    expect(sobras).toEqual([]);
  });

  test('quem declara `consome` chama a guarda no próprio código, para cada recurso', () => {
    for (const [nome, decl] of Object.entries(DECLARACOES_DE_COTA)) {
      if (decl.tipo !== 'consome') continue;
      const texto = casos.get(nome) as string;
      for (const recurso of decl.recursos) {
        expect(texto, `${nome} deve chamar a guarda para '${recurso}'`).toMatch(
          new RegExp(`guarda\\s*\\.\\s*garantir(Depois)?\\(\\s*[^)]*'${recurso}'`),
        );
      }
      if (decl.historico) {
        expect(texto, `${nome} deve garantir o histórico`).toContain('garantirHistorico');
      }
      expect(texto, `${nome} deve usar a guarda`).toContain('guarda.');
    }
  });
});

describe('T2-O7 CA-F04: cada funcionalidade do plano é aplicada onde deve (RN-FUN-01)', () => {
  const casos = casosDeUsoFinanceiros();
  /** Lista fixa, escrita aqui de propósito: apagar a declaração em produção tem de quebrar a CI. */
  const NA_UNIDADE_DE_TRABALHO = {
    ImportarFatura: 'importacaoPdf',
    ConsultarRelatorioAnual: 'relatorioAnual',
    ConsultarCategoriasDoAno: 'relatorioAnual',
  };
  const NO_PROPRIO_CODIGO = {
    // Antes de gastar CPU com o PDF.
    ImportarFatura: 'importacaoPdf',
    ConsultarPreferencias: 'modo503020',
    AtualizarPreferencias: 'modo503020',
    ConsultarResumoMes: 'modo503020',
  };

  test('T2-O7 CA-F04: as declarações são exatamente as da lista', () => {
    const declaradas = Object.entries(DECLARACOES_DE_COTA).flatMap(([nome, d]) =>
      d.funcionalidade ? [[nome, d.funcionalidade]] : [],
    );
    expect(Object.fromEntries(declaradas)).toEqual(NA_UNIDADE_DE_TRABALHO);
  });

  test('T2-O7 CA-F04: quem confere por conta própria chama a guarda', () => {
    for (const [nome, funcionalidade] of Object.entries(NO_PROPRIO_CODIGO)) {
      expect(casos.get(nome) as string, nome).toMatch(
        new RegExp(`garantirFuncionalidade\\([^)]*'${funcionalidade}'\\s*,?\\s*\\)`),
      );
    }
  });
});
