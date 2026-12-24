import { expect, test } from 'bun:test';
import { caixaDoEmail, ehProvedorPublico } from './provedores-de-email';

test('T2-O6 CA-A03: reconhece provedor público, em qualquer caixa; domínio próprio não é', () => {
  for (const email of ['a@gmail.com', 'a@GoogleMail.com', 'a@globo.com', 'a@uol.com.br']) {
    expect(ehProvedorPublico(email)).toBe(true);
  }
  for (const email of ['a@empresa.com.br', 'a@mail.gmail.com.br', 'a@naogmail.com']) {
    expect(ehProvedorPublico(email)).toBe(false);
  }
});

test('T2-O6 CA-A03: +tag, caixa alta e pontos do Gmail são a mesma caixa', () => {
  for (const email of ['anasilva@gmail.com', 'Ana.Silva+1@gmail.com', 'a.n.a.silva@googlemail.com']) {
    expect(caixaDoEmail(email)).toBe('anasilva@gmail.com');
  }
  expect(caixaDoEmail('ana+x@empresa.com')).toBe('ana@empresa.com');
});

test('T2-O6 CA-A03: fora do Gmail o ponto distingue caixas', () => {
  expect(caixaDoEmail('ana.silva@empresa.com')).toBe('ana.silva@empresa.com');
  expect(caixaDoEmail('+tag@empresa.com')).toBe('+tag@empresa.com');
});
