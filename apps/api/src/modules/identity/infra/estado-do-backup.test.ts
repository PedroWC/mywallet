import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lerUltimaCopiaExterna } from './estado-do-backup';

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'estado-'));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

test('T2-O6 CA-B02: lê o marcador; ausente, sem diretório ou malformado é null', async () => {
  expect(await lerUltimaCopiaExterna(undefined)).toBeNull();
  expect(await lerUltimaCopiaExterna(dir)).toBeNull();
  await writeFile(join(dir, 'ultimo_ok_externo'), '1766577600\n');
  expect((await lerUltimaCopiaExterna(dir))?.getTime()).toBe(1_766_577_600_000);
  for (const ruim of ['', 'abc', '-1', '1766577600 x']) {
    await writeFile(join(dir, 'ultimo_ok_externo'), ruim);
    expect(await lerUltimaCopiaExterna(dir)).toBeNull();
  }
});
