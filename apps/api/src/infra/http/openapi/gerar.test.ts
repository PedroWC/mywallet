import { describe, expect, test } from 'bun:test';
import { montarAppDeDocumentacao } from './app-de-documentacao';
import { CATALOGO } from './catalogo';
import { ARQUIVO_OPENAPI, textoDoContrato } from './cli-gerar';
import { gerarOpenApi } from './gerar';

type Operacao = {
  operationId: string;
  summary: string;
  security: unknown[];
  responses: Record<string, unknown>;
};
type Contrato = { openapi: string; paths: Record<string, Record<string, Operacao>> };

const contrato = gerarOpenApi(montarAppDeDocumentacao()) as unknown as Contrato;
const operacoes = Object.entries(contrato.paths).flatMap(([caminho, metodos]) =>
  Object.entries(metodos).map(([metodo, op]) => ({ caminho, metodo: metodo.toUpperCase(), op })),
);

describe('contrato OpenAPI (RNF de documentação da API)', () => {
  test('toda rota registrada tem entrada no catálogo e nenhuma entrada ficou órfã', () => {
    // `gerarOpenApi` lança se houver diferença; chegar aqui já prova a sincronia.
    expect(operacoes).toHaveLength(Object.keys(CATALOGO).length);
  });

  test('é OpenAPI 3.1, com resumo e operationId único em toda operação', () => {
    expect(contrato.openapi).toBe('3.1.0');
    const ids = operacoes.map((o) => o.op.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { op } of operacoes) expect(op.summary.length).toBeGreaterThan(0);
  });

  test('só estas operações dispensam sessão (RN-ISO-01: nada financeiro é público)', () => {
    const publicas = operacoes
      .filter((o) => o.op.security.length === 0)
      .map((o) => `${o.metodo} ${o.caminho.replace('/api/v1', '')}`)
      .sort();
    expect(publicas).toEqual(
      [
        'GET /health',
        'GET /planos',
        'GET /privacidade',
        'POST /webhooks/mercado-pago',
        'GET /ready',
        'GET /termos',
        'POST /auth/login',
        'POST /auth/refresh',
        'POST /auth/logout',
        'POST /erros-cliente',
        'POST /auth/senha/esqueci',
        'GET /auth/senha/redefinir/{token}',
        'POST /auth/senha/redefinir',
        'GET /cadastro/confirmar/{token}',
        'GET /cadastro/estado',
        'GET /convites/{token}',
        'POST /cadastro/confirmar',
        'POST /cadastro/lista-de-espera',
        'POST /cadastro/solicitar',
        'POST /convites/{token}/aceitar',
      ].sort(),
    );
  });

  test('toda rota /admin exige o papel ADMIN (RN-USR-08, ADR-07)', () => {
    const admin = operacoes.filter((o) => o.caminho.startsWith('/api/v1/admin/'));
    expect(admin.length).toBeGreaterThan(0);
    for (const { op } of admin) {
      expect(op.security).toEqual([{ bearer: [] }]);
      expect(op.responses['403']).toBeDefined();
    }
  });

  test('o arquivo versionado em docs/api/openapi.json está em dia (rode `bun run openapi`)', async () => {
    const versionado = await Bun.file(ARQUIVO_OPENAPI).text();
    expect(versionado).toBe(textoDoContrato());
  });
});
