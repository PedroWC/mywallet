import { Outlet } from 'react-router-dom';
import { BarraInferior } from './BarraInferior';

export function AppShell() {
  return (
    <div className="mx-auto min-h-dvh max-w-3xl pb-20">
      <main className="p-4">
        <Outlet />
      </main>
      <BarraInferior />
    </div>
  );
}
