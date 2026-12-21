// Aplica o tema salvo antes da primeira pintura, para não piscar o tema errado.
// Mantenha a chave igual a CHAVE_TEMA de src/lib/tema.tsx.
try {
  var t = localStorage.getItem('extrato.tema');
  if (t === 'claro' || t === 'escuro') document.documentElement.setAttribute('data-tema', t);
} catch (e) {}
