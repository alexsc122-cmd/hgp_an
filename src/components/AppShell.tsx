import { ReactNode, useEffect, useState } from 'react';
import { Usuario, MODULOS, modulosDeUsuario } from '../types';
import type { Pantalla } from './ModuleHub';

const rolLabel = (u: Usuario) =>
  u.rol === 'admin' ? 'Administrador' : u.rol === 'validador' ? 'Validador' : 'Operador';

const Logo = ({ size = 32 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 56 56" fill="none">
    <circle cx="22" cy="24" r="10" fill="#f97316" fillOpacity="0.95" />
    <circle cx="34" cy="24" r="10" fill="#14b8a6" fillOpacity="0.75" />
    <circle cx="28" cy="33" r="10" fill="#fb923c" fillOpacity="0.6" />
  </svg>
);

const Icono = ({ d }: { d: string }) => (
  <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" d={d} />
  </svg>
);

const ICONOS: Record<string, string> = {
  inicio: 'M2.25 12l8.95-8.95a1.125 1.125 0 011.59 0L21.75 12M4.5 9.75v10.125c0 .62.5 1.125 1.125 1.125H9.75v-4.875c0-.62.5-1.125 1.125-1.125h2.25c.62 0 1.125.5 1.125 1.125V21h4.125c.62 0 1.125-.5 1.125-1.125V9.75',
  temperaturas: 'M12 3a2.25 2.25 0 00-2.25 2.25v8.13a4.5 4.5 0 104.5 0V5.25A2.25 2.25 0 0012 3zm0 6v6.75',
  inventario: 'M20.25 7.5l-.63 10.63a2.25 2.25 0 01-2.24 2.12H6.62a2.25 2.25 0 01-2.24-2.12L3.75 7.5M10 11.25h4M3.38 7.5h17.25c.62 0 1.12-.5 1.12-1.12v-1.5c0-.63-.5-1.13-1.12-1.13H3.38c-.63 0-1.13.5-1.13 1.13v1.5c0 .62.5 1.12 1.13 1.12z',
  usuarios: 'M15 19.13a9.38 9.38 0 002.63.37 9.34 9.34 0 004.12-.95 4.13 4.13 0 00-7.53-2.49M15 19.13v-.01c0-1.11-.29-2.16-.78-3.07M15 19.13v.1A12.32 12.32 0 018.62 21c-2.33 0-4.51-.64-6.37-1.77v-.1a6.38 6.38 0 0111.96-3.08M12 6.38a3.38 3.38 0 11-6.75 0 3.38 3.38 0 016.75 0zm8.25 2.25a2.63 2.63 0 11-5.25 0 2.63 2.63 0 015.25 0z',
  salir: 'M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75',
  menu: 'M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5',
};

export default function AppShell({ currentUser, activo, onNavigate, onLogout, mostrarInicio, children }: {
  currentUser: Usuario;
  activo: Pantalla | null;
  onNavigate: (p: Pantalla | null) => void;
  onLogout: () => void;
  mostrarInicio: boolean;
  children: ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  useEffect(() => { setAbierto(false); }, [activo]);

  const permitidos = modulosDeUsuario(currentUser);
  const items: { id: Pantalla | null; label: string; icono: string }[] = [
    ...(mostrarInicio ? [{ id: null, label: 'Inicio', icono: ICONOS.inicio }] : []),
    ...MODULOS.filter(m => permitidos.includes(m.id)).map(m => ({ id: m.id as Pantalla, label: m.id === 'temperaturas' ? 'Temperaturas' : 'Inventario', icono: ICONOS[m.id] })),
    ...(currentUser.rol === 'admin' ? [{ id: 'usuarios' as Pantalla, label: 'Usuarios', icono: ICONOS.usuarios }] : []),
  ];
  const actual = items.find(i => i.id === activo);
  const iniciales = currentUser.nombre.split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();

  const sidebar = (
    <div className="h-full flex flex-col text-white" style={{ background: 'linear-gradient(180deg, #0b3b3a 0%, #0f5f5b 100%)' }}>
      <div className="px-5 py-5 flex items-center gap-3 border-b border-white/10">
        <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shadow"><Logo /></div>
        <div className="min-w-0">
          <div className="font-bold tracking-wide leading-tight">VIVENS</div>
          <div className="text-[11px] text-teal-100/70 truncate">Clínica Renal El Puyo</div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
        <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-teal-100/50">Módulos</div>
        {items.map(it => {
          const sel = it.id === activo;
          return (
            <button key={it.label} onClick={() => onNavigate(it.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${sel ? 'bg-white/15 text-white shadow-inner' : 'text-teal-50/80 hover:bg-white/10 hover:text-white'}`}>
              <Icono d={it.icono} />
              <span>{it.label}</span>
              {sel && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-orange-400" />}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10">
        <div className="flex items-center gap-3 px-2 py-2">
          <div className="w-9 h-9 rounded-full bg-teal-400/20 border border-teal-300/30 flex items-center justify-center text-xs font-bold">{iniciales}</div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium truncate">{currentUser.nombre}</div>
            <div className="text-[11px] text-teal-100/60">{rolLabel(currentUser)}</div>
          </div>
        </div>
        <button onClick={onLogout} className="mt-1 w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-teal-50/80 hover:bg-white/10 hover:text-white transition-colors">
          <Icono d={ICONOS.salir} /> Cerrar sesión
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 lg:pl-64">
      {/* Escritorio */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-64 z-30 no-print">{sidebar}</aside>

      {/* Móvil: barra superior + cajón */}
      <div className="lg:hidden sticky top-0 z-30 flex items-center gap-3 px-4 py-3 text-white no-print" style={{ background: '#0b3b3a' }}>
        <button onClick={() => setAbierto(true)} className="p-1 -ml-1 rounded-lg hover:bg-white/10" aria-label="Abrir menú"><Icono d={ICONOS.menu} /></button>
        <div className="w-7 h-7 rounded-lg bg-white flex items-center justify-center"><Logo size={22} /></div>
        <span className="font-semibold text-sm truncate">{actual?.label ?? 'VIVENS'}</span>
      </div>
      {abierto && (
        <div className="lg:hidden fixed inset-0 z-40 no-print">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setAbierto(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85%] shadow-2xl fade-up">{sidebar}</div>
        </div>
      )}

      <div className="min-w-0">{children}</div>
    </div>
  );
}
