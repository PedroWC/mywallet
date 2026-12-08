import { Navigate, Route, Routes } from 'react-router-dom';
import { PaginaFaturas } from '../features/faturas/PaginaFaturas';
import { PaginaLancamentos } from '../features/lancamentos/PaginaLancamentos';
import { PaginaMais } from '../features/mais/PaginaMais';
import { PaginaMes } from '../features/mes/PaginaMes';
import { AppShell } from './layout/AppShell';

export function Rotas() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Navigate to="/mes" replace />} />
        <Route path="mes" element={<PaginaMes />} />
        <Route path="lancamentos" element={<PaginaLancamentos />} />
        <Route path="faturas" element={<PaginaFaturas />} />
        <Route path="mais" element={<PaginaMais />} />
      </Route>
    </Routes>
  );
}
