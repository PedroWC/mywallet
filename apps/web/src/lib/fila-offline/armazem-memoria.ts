import type { ArmazemFila, ItemFila } from './tipos';

/** Armazém em memória: usado nos testes e como substituto onde não há IndexedDB. */
export function criarArmazemMemoria(opcoes: { disponivel?: boolean } = {}): ArmazemFila {
  const itens = new Map<string, ItemFila>();
  const cadastros = new Map<string, unknown>();
  const chaveCadastro = (usuarioId: string, chave: string) => `${usuarioId}:${chave}`;
  return {
    async disponivel() {
      return opcoes.disponivel ?? true;
    },
    async adicionar(item) {
      itens.set(item.id, structuredClone(item));
    },
    async listar(usuarioId) {
      return [...itens.values()]
        .filter((i) => i.usuarioId === usuarioId)
        .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm))
        .map((i) => structuredClone(i));
    },
    async atualizar(item) {
      if (itens.has(item.id)) itens.set(item.id, structuredClone(item));
    },
    async remover(id) {
      itens.delete(id);
    },
    async apagarDoUsuario(usuarioId) {
      for (const [id, i] of itens) if (i.usuarioId === usuarioId) itens.delete(id);
      for (const k of cadastros.keys()) if (k.startsWith(`${usuarioId}:`)) cadastros.delete(k);
    },
    async lerCadastro(usuarioId, chave) {
      const v = cadastros.get(chaveCadastro(usuarioId, chave));
      return v === undefined ? null : structuredClone(v);
    },
    async gravarCadastro(usuarioId, chave, valor) {
      cadastros.set(chaveCadastro(usuarioId, chave), structuredClone(valor));
    },
  };
}
