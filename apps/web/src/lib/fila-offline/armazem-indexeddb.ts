/**
 * Armazém real da fila offline, sobre a API nativa do IndexedDB (sem dependência nova).
 * Não tem teste de unidade: o happy-dom não traz um IndexedDB confiável. O comportamento real é
 * coberto pelo e2e `telas/fila-offline.spec.ts` (T10). A lógica testável fica em `fila.ts`.
 */
import { type ArmazemFila, ErroArmazem, type ItemFila } from './tipos';

const NOME_BANCO = 'extrato-offline';
const VERSAO = 1;
const FILA = 'fila';
const CADASTROS = 'cadastros';

interface RegistroCadastro {
  usuarioId: string;
  chave: string;
  valor: unknown;
}

function promessa<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new ErroArmazem('Falha ao acessar o armazenamento do aparelho.', req.error));
  });
}

function concluida(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(new ErroArmazem('Falha ao gravar no armazenamento do aparelho.', tx.error));
    tx.onerror = () => reject(new ErroArmazem('Falha ao gravar no armazenamento do aparelho.', tx.error));
  });
}

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(NOME_BANCO, VERSAO);
    req.onupgradeneeded = () => {
      const db = req.result;
      const fila = db.createObjectStore(FILA, { keyPath: 'id' });
      fila.createIndex('usuarioId', 'usuarioId');
      db.createObjectStore(CADASTROS, { keyPath: ['usuarioId', 'chave'] });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new ErroArmazem('Armazenamento do aparelho indisponível.', req.error));
    req.onblocked = () => reject(new ErroArmazem('Armazenamento do aparelho bloqueado.'));
  });
}

export function criarArmazemIndexedDb(): ArmazemFila {
  let banco: Promise<IDBDatabase> | null = null;
  const db = () => {
    banco ??= abrir().catch((e: unknown) => {
      banco = null; // permite nova tentativa depois
      throw e;
    });
    return banco;
  };

  async function gravar(fn: (tx: IDBTransaction) => void, lojas: string[]): Promise<void> {
    const tx = (await db()).transaction(lojas, 'readwrite');
    fn(tx);
    await concluida(tx);
  }

  return {
    async disponivel() {
      if (typeof indexedDB === 'undefined') return false;
      try {
        await db();
        return true;
      } catch {
        return false;
      }
    },
    adicionar: (item) =>
      gravar(
        (tx) => {
          tx.objectStore(FILA).add(item);
        },
        [FILA],
      ),
    async listar(usuarioId) {
      const tx = (await db()).transaction(FILA, 'readonly');
      const itens = await promessa<ItemFila[]>(tx.objectStore(FILA).index('usuarioId').getAll(usuarioId));
      return itens.sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
    },
    atualizar: (item) =>
      gravar(
        (tx) => {
          // Só regrava se o item ainda existe: descartar ou apagar durante um envio não pode ressuscitá-lo.
          const loja = tx.objectStore(FILA);
          const atual = loja.get(item.id);
          atual.onsuccess = () => {
            if (atual.result !== undefined) loja.put(item);
          };
        },
        [FILA],
      ),
    remover: (id) =>
      gravar(
        (tx) => {
          tx.objectStore(FILA).delete(id);
        },
        [FILA],
      ),
    async apagarDoUsuario(usuarioId) {
      const conexao = await db();
      const tx = conexao.transaction([FILA, CADASTROS], 'readwrite');
      const chaves = await promessa<IDBValidKey[]>(
        tx.objectStore(FILA).index('usuarioId').getAllKeys(usuarioId),
      );
      for (const k of chaves) tx.objectStore(FILA).delete(k);
      tx.objectStore(CADASTROS).delete(IDBKeyRange.bound([usuarioId, ''], [usuarioId, '￿']));
      await concluida(tx);
    },
    async lerCadastro(usuarioId, chave) {
      const tx = (await db()).transaction(CADASTROS, 'readonly');
      const r = await promessa<RegistroCadastro | undefined>(
        tx.objectStore(CADASTROS).get([usuarioId, chave]),
      );
      return r?.valor ?? null;
    },
    gravarCadastro: (usuarioId, chave, valor) =>
      gravar(
        (tx) => {
          tx.objectStore(CADASTROS).put({ usuarioId, chave, valor } satisfies RegistroCadastro);
        },
        [CADASTROS],
      ),
  };
}
