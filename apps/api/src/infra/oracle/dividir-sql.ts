/** Divide um script SQL em comandos: remove comentários `--`, separa em `;` fora de aspas e descarta COMMIT. */
export function dividirSql(texto: string): string[] {
  const comandos: string[] = [];
  let atual = '';
  let emAspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i] as string;
    if (emAspas) {
      atual += c;
      if (c === "'") emAspas = false; // '' escapado reabre no próximo caractere
      continue;
    }
    if (c === "'") {
      emAspas = true;
      atual += c;
    } else if (c === '-' && texto[i + 1] === '-') {
      while (i < texto.length && texto[i] !== '\n') i++;
      atual += '\n';
    } else if (c === ';') {
      comandos.push(atual);
      atual = '';
    } else {
      atual += c;
    }
  }
  comandos.push(atual);
  return comandos.map((s) => s.trim()).filter((s) => s !== '' && s.toUpperCase() !== 'COMMIT');
}
