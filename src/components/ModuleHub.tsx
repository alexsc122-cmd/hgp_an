import { ReactNode } from 'react';
import { Usuario, MODULOS, ModuloId, modulosDeUsuario } from '../types';

export type Pantalla = ModuloId | 'usuarios';

const rolLabel = (u: Usuario) =>
  u.rol === 'admin' ? '👑 Administrador' : u.rol === 'validador' ? '🔏 Validador' : '👤 Operador';

/** Barra superior común a los módulos nuevos. */
export function ModuleNav({ titulo, currentUser, onHome, onLogout, children }: {
  titulo: string;
  currentUser: Usuario;
  onHome?: () => void;
  onLogout: () => void;
  children?: ReactNode;
}) {
  return (
    <nav className="text-white px-4 sm:px-6 py-3 flex items-center gap-3 shadow-lg no-print" style={{ background: 'linear-gradient(135deg, #0f766e, #0d9488)' }}>
      {onHome && (
        <button onClick={onHome} className="text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg transition-colors shrink-0" title="Volver a módulos">
          ⌂ Módulos
        </button>
      )}
      <div className="flex-1 min-w-0">
        <div className="font-bold text-base leading-tight truncate">VIVENS — {titulo}</div>
        <div className="text-xs text-teal-100 truncate">Clínica Renal El Puyo — Ecuador</div>
      </div>
      <div className="text-right hidden sm:block">
        <div className="text-xs font-semibold">{currentUser.nombre}</div>
        <div className="text-xs text-teal-200">{rolLabel(currentUser)}</div>
      </div>
      {children}
      <button onClick={onLogout} className="text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg transition-colors shrink-0">
        Cerrar sesión
      </button>
    </nav>
  );
}

export default function ModuleHub({ currentUser, onSelect, onLogout }: {
  currentUser: Usuario;
  onSelect: (p: Pantalla) => void;
  onLogout: () => void;
}) {
  const permitidos = modulosDeUsuario(currentUser);
  const cards: { id: Pantalla; icono: string; nombre: string; descripcion: string }[] = [
    ...MODULOS.filter(m => permitidos.includes(m.id)),
    ...(currentUser.rol === 'admin'
      ? [{ id: 'usuarios' as const, icono: '👥', nombre: 'Usuarios', descripcion: 'Cuentas, roles y acceso a cada módulo' }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 to-slate-100">
      <ModuleNav titulo="Sistema de Gestión" currentUser={currentUser} onLogout={onLogout} />
      <main className="max-w-4xl mx-auto px-4 py-10">
        <h1 className="text-2xl font-bold text-teal-900">Hola, {currentUser.nombre.split(' ')[0]} 👋</h1>
        <p className="text-sm text-gray-500 mt-1 mb-8">Elige el módulo con el que vas a trabajar.</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map(c => (
            <button
              key={c.id}
              onClick={() => onSelect(c.id)}
              className="text-left bg-white rounded-2xl shadow-sm hover:shadow-md border border-gray-100 hover:border-teal-300 p-6 transition-all group"
            >
              <div className="text-4xl mb-3">{c.icono}</div>
              <div className="font-bold text-teal-900 group-hover:text-teal-700">{c.nombre}</div>
              <div className="text-xs text-gray-500 mt-1">{c.descripcion}</div>
            </button>
          ))}
        </div>
        {cards.length === 0 && (
          <p className="text-sm text-gray-500 bg-white rounded-xl p-6 text-center">No tienes módulos asignados. Pide acceso al administrador.</p>
        )}
      </main>
    </div>
  );
}
