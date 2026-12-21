// Aplica o tema salvo antes da primeira pintura, para não piscar o tema errado.
// Mantenha a chave igual a CHAVE_TEMA de src/lib/tema.tsx.
try {
  const tema = localStorage.getItem('extrato.tema');
  if (tema === 'claro' || tema === 'escuro') document.documentElement.setAttribute('data-tema', tema);
} catch {
  // Sem armazenamento: o tema segue o sistema.
}
