import { Client } from 'pg';

/**
 * Preload dos testes de integração: consulta pedida com outra em andamento no mesmo cliente falha. A unidade de
 * trabalho tem uma conexão só, então `Promise.all` sobre o mesmo `cx` não ganha tempo e deixa de funcionar no
 * `pg` 9. O driver só avisa uma vez por processo; aqui toda ocorrência aparece. Lê campos internos do `pg`: se
 * mudarem, `consulta-simultanea.int.test.ts` falha.
 */
type ClienteInterno = { _activeQuery?: unknown; _queryQueue?: unknown[] };
type Consulta = (this: ClienteInterno, ...args: unknown[]) => unknown;

const prototipo = Client.prototype as unknown as { query: Consulta };
const original = prototipo.query;

prototipo.query = function (this: ClienteInterno, ...args: unknown[]) {
  if (this._activeQuery || (this._queryQueue?.length ?? 0) > 0) {
    throw new Error(
      'Consulta simultânea no mesmo cliente: use await em sequência (a unidade de trabalho tem uma conexão só).',
    );
  }
  return original.apply(this, args);
};
